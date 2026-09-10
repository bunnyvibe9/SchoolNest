<script lang="ts">
  import type { Snippet } from 'svelte'
  let { title, description, children }: { title: string; description: string; children?: Snippet } =
    $props()
</script>

<section>
  <h2>{title}</h2>
  <p class="muted">{description}</p>
  {@render children?.()}
</section>

<style>
  section {
    padding: 64px 32px;
    border: 1px dashed var(--border);
    text-align: center;
    display: grid;
    justify-items: center;
    gap: 16px;
  }
</style>
