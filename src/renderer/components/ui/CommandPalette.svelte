<script lang="ts">
  import Dialog from './Dialog.svelte'
  import SearchInput from './SearchInput.svelte'
  let {
    open = $bindable(false),
    commands,
  }: { open?: boolean; commands: { label: string; run: () => void }[] } = $props()
  let search = $state('')
  const filtered = $derived(
    commands.filter((item) => item.label.toLocaleLowerCase().includes(search.toLocaleLowerCase())),
  )
  $effect(() => {
    if (!open) search = ''
  })
</script>

<Dialog bind:open title="ไปที่"
  ><div class="stack">
    <SearchInput bind:value={search} label="ค้นหาคำสั่ง" />
    <nav aria-label="คำสั่ง">
      {#each filtered as command (command.label)}<button
          type="button"
          onclick={() => {
            open = false
            command.run()
          }}>{command.label}</button
        >{:else}<p class="muted">ไม่พบคำสั่ง</p>{/each}
    </nav>
  </div></Dialog
>

<style>
  nav {
    display: grid;
    gap: 4px;
  }
  button {
    text-align: left;
    padding: 6px 10px;
    border-radius: var(--radius-default);
    border: 0;
    background: var(--bg);
    color: var(--fg);
  }
  button:hover {
    background: var(--secondary);
  }
</style>
