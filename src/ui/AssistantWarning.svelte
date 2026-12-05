<script lang="ts">
  import { onMount } from 'svelte';
  import type { AssistantRepo } from '../data/assistant-repo';
  import { assistantWarning, warningText } from '../domain/assistant-warning';

  let { repo, onPair }: { repo: AssistantRepo; onPair: () => void } = $props();

  let text = $state<{ title: string; body: string } | null>(null);

  // Remounted after each check-in and each close of the Assistant sheet, so this re-reads (s35).
  onMount(async () => {
    const result = await repo.warningState();
    if (!result.ok) return;
    const warning = assistantWarning(result.value);
    text = warning ? warningText(warning) : null;
  });
</script>

{#if text}
  <section class="banner" aria-label="Assistant connection">
    <p class="title">{text.title}</p>
    <p>{text.body}</p>
    <div class="buttons">
      <button type="button" onclick={onPair}>Pair</button>
    </div>
  </section>
{/if}

<style>
  .banner {
    margin: 0.5rem 0 0.75rem;
    padding: 0.75rem 1rem;
    border-radius: 12px;
    background: var(--accent-soft);
  }
  p {
    margin: 0 0 0.5rem;
  }
  .title {
    font-weight: 600;
  }
  .buttons {
    display: flex;
    justify-content: flex-end;
  }
  button {
    min-width: 44px;
    min-height: 44px;
    padding: 0 1rem;
    border: 0;
    border-radius: 10px;
    background: var(--fill);
    color: #fff;
    font: inherit;
    font-weight: 600;
  }
</style>
