<script lang="ts">
  // Original small outlined symbols; no GitHub source or external assets.
  let { name = 'record', size = 16 }: { name?: string; size?: number } = $props()
  const paths: Record<string, string> = {
    record: 'M3 2.5h10v11H3z M5 6h6 M5 9h6',
    people:
      'M6 7a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5 M1.5 14v-2a4.5 4.5 0 0 1 9 0v2 M11 3a2.5 2.5 0 0 1 0 5 M12 10a3 3 0 0 1 2.5 3v1',
    calendar: 'M2 4h12v10H2z M5 2v4 M11 2v4 M2 7h12',
    settings: 'M2 4h12 M2 12h12 M5 2v4 M11 10v4',
    book: 'M8 4C5 2 3 2 1 3v10c3-1 5-1 7 1 2-2 4-2 7-1V3c-2-1-4-1-7 1z M8 4v10',
    search: 'M10.5 10.5 14 14 M7 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10',
    close: 'M4 4l8 8 M12 4l-8 8',
    more: 'M3 8h.1 M8 8h.1 M13 8h.1',
  }
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 16 16"
  fill="none"
  stroke="currentColor"
  stroke-width="1.5"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
  focusable="false"><path d={paths[name] ?? paths.record} /></svg
>
