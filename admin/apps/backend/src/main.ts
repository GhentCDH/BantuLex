import 'reflect-metadata';
import 'dotenv/config';
import { Module, Catch, HttpException, type ExceptionFilter, type ArgumentsHost } from '@nestjs/common';
import { APP_GUARD, NestFactory } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import helmet from 'helmet';
import { CroutonApiModule, DataSourceRegistry, ResourceConfigRegistry } from '@ghentcdh/crouton-api';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { BulkController } from './app/bulk/bulk.controller.js';
import { setPrismaClient } from './app/bulk/bulk.service.js';
import { BlrController } from './app/blr/blr.controller.js';
import { FilterBuilderInterceptor } from './app/filter-builder.js';
import { deleteTarget, findReferences, referencesMessage } from './app/delete-conflict.js';
import { setPrismaClient as setBlrPrismaClient } from './app/blr/blr.service.js';
import express from 'express';
import { Prisma, type PrismaClient } from '@prisma/client';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { root, databasePath } from './paths.js';

process.chdir(root);
if (!existsSync(databasePath)) throw new Error(`Database does not exist: ${databasePath}`);

@Catch(Prisma.PrismaClientKnownRequestError, Prisma.PrismaClientValidationError)
class DatabaseErrors implements ExceptionFilter {
  constructor(private readonly prisma:PrismaClient) {}
  catch(error:unknown,host:ArgumentsHost) {
    const e=error as {code?:string;message?:string};
    const response=host.switchToHttp().getResponse();
    // A delete blocked by a foreign key: name the tables that still refer to the record, and how many rows.
    const request=host.switchToHttp().getRequest<express.Request>();
    const target=e.code==='P2003' ? deleteTarget(request.method,request.path) : null;
    if(target) return this.deleteConflict(response,target.table,target.id);
    if(error instanceof HttpException) return response.status(error.getStatus()).json(error.getResponse());
    if(error instanceof Prisma.PrismaClientValidationError) return response.status(400).json({statusCode:400,message:'Invalid field value or query. Check the entered values.'});
    const mapped:Record<string,[number,string]>={P2002:[409,'A record with these unique values already exists.'],P2003:[409,'This change conflicts with a related record. Check the references or remove dependent links first.'],P2025:[404,'This record no longer exists.'],P2011:[400,'A required field is missing.']};
    const match=mapped[e.code || ''];
    if(match) return response.status(match[0]).json({statusCode:match[0],message:match[1]});
    console.error(error);
    return response.status(500).json({statusCode:500,message:'The database operation failed. Your changes were not saved.'});
  }
  private async deleteConflict(response:express.Response,table:string,id:number) {
    let message='This record is still used by other records. Repoint or remove them first.';
    try {
      const references=await findReferences(this.prisma,table,id);
      if(references.length) message=referencesMessage(table,id,references);
    } catch(lookupError) { console.error(lookupError); }
    response.status(409).json({statusCode:409,message});
  }
}
const here=dirname(fileURLToPath(import.meta.url));
// Per-client request limit on the API (Crouton's scaffold default is 600/minute). The reflexes editor saves a row per
// request, so a fill over a 500-row page is a burst of 500 PATCHes; RATE_LIMIT_PER_MINUTE overrides the default.
const rateLimit=Number(process.env.RATE_LIMIT_PER_MINUTE) || 6000;
@Module({
  imports:[
    await CroutonApiModule.forResourceDir(resolve(here,'app/resources'),resolve(here,'app/data-sources'),{baseUrl:'',prefix:'api'}),
    ThrottlerModule.forRoot([{ttl:60_000,limit:rateLimit}]),
  ],
  controllers:[BulkController,BlrController],
  providers:[{provide:APP_GUARD,useClass:ThrottlerGuard}],
})
class AppModule {}
const app=await NestFactory.create<NestExpressApplication>(AppModule,{logger:['error','warn','log']});
// Behind a reverse proxy (Caddy) TRUST_PROXY=1 makes the rate limit see the client's address, not the proxy's.
const trustProxy=process.env.TRUST_PROXY;
if(trustProxy) app.set('trust proxy',/^\d+$/.test(trustProxy) ? Number(trustProxy) : trustProxy==='true' ? true : trustProxy);
// Security headers. No Content-Security-Policy (MapLibre uses blob workers) and no HSTS: HTTPS and HSTS are the
// reverse proxy's, and HSTS sent here would also bind the public site's host.
app.use(helmet({contentSecurityPolicy:false,strictTransportSecurity:false,crossOriginResourcePolicy:{policy:'cross-origin'}}));
// CORS is off unless CORS_ORIGINS lists other origins (comma-separated) that may call the API.
const corsOrigins=(process.env.CORS_ORIGINS ?? '').split(',').map(o=>o.trim()).filter(Boolean);
if(corsOrigins.length) app.enableCors({origin:corsOrigins});
// Bulk imports post thousands of rows; the default JSON limit is 100 kB.
app.useBodyParser('json',{limit:'25mb'});
// The bulk API uses the same PrismaClient (and SQLite connection) as Crouton.
const prismaClient=app.get(DataSourceRegistry,{strict:false}).resolveClient('default') as PrismaClient;
// Connection settings of the default datasource (not in its module: Crouton require()s it, so no top-level await).
await prismaClient.$executeRawUnsafe('PRAGMA foreign_keys = ON');
await prismaClient.$executeRawUnsafe('PRAGMA recursive_triggers = OFF');
setPrismaClient(prismaClient);
setBlrPrismaClient(prismaClient);
app.useGlobalFilters(new DatabaseErrors(prismaClient));
app.useGlobalInterceptors(new FilterBuilderInterceptor(prismaClient));
app.enableShutdownHooks();
const configs=await app.get(ResourceConfigRegistry).getAll();
if(configs.length!==23) throw new Error(`Expected 23 resources, loaded ${configs.length}. Inspect resource errors.`);
const frontend=resolve(root,'dist/frontend');
// The UI is built with base /admin/ (vite.config.ts); the API stays at /api.
const uiBase='/admin';
if(existsSync(frontend)) {
  app.use((req:express.Request,res:express.Response,next:express.NextFunction)=>{
    if(req.method==='GET' && (req.path==='/' || req.path===uiBase)) res.redirect(`${uiBase}/`);
    else next();
  });
  app.use(uiBase,express.static(frontend,{redirect:false}));
  app.use(uiBase,(req:express.Request,res:express.Response,next:express.NextFunction)=>{
    if(req.method==='GET' && req.accepts('html')) res.sendFile(resolve(frontend,'index.html'));
    else next();
  });
}
const host=process.env.HOST || '127.0.0.1';
await app.listen(Number(process.env.PORT || 4444),host);
console.log(`BantuLex: http://${host}:${process.env.PORT || 4444}${uiBase}/ — ${configs.length} resources — ${databasePath}`);
