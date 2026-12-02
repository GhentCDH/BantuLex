<script setup lang="ts">
// Read-only view of a created_at/updated_at/undone_at field: the stored UTC time in the browser's time zone.
// Crouton's own date renderer reads a zone-less value as local time and prints it in UTC.
import { useControlBinding, type ControlElement, type JsonSchema } from '@ghentcdh/crouton-vue';
import { localTime, storedTitle } from './time';
const props = defineProps<{ uischema: ControlElement; schema: JsonSchema }>();
const { value, wrapper } = useControlBinding(props.uischema, props.schema);
</script>
<template>
  <!-- Same row layout as Crouton's read-only fields: label cell, then the value. -->
  <div class="flex flex-row h-full timestamp-value">
    <div class="text-xs bg-base-200 p-2 h-full border-b border-gray-200 max-w-96 text-left font-semibold text-text-accent flex items-center" style="min-width: 150px;"><span>{{ wrapper.label }}</span></div>
    <div class="h-full p-2 min-w-0 text-sm flex items-center">
      <span v-if="value == null || value === ''" class="opacity-60 px-0.5">—</span>
      <time v-else class="px-0.5" :title="storedTitle(value)">{{ localTime(value) }}</time>
    </div>
  </div>
</template>
