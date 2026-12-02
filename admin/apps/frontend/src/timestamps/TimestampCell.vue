<script setup lang="ts">
// Table cell of a created_at/updated_at/undone_at column: the stored UTC time in the browser's time zone.
import { computed } from 'vue';
import { localTime, storedTitle } from './time';
const props = defineProps<{ data: Record<string, unknown>; column: { id: string } }>();
const value = computed(() => props.data?.[props.column.id]);
</script>
<template>
  <time v-if="value != null && value !== ''" class="truncate timestamp-cell" :title="storedTitle(value)">{{ localTime(value) }}</time>
</template>
