<script lang="ts">
  import { toasts } from '../store/stores.js';
  import { dismissToast } from '../store/actions.js';

  const AUTO_DISMISS_MS = 6000;
  function autoDismiss(_node: HTMLElement, id: number) {
    const timer = setTimeout(() => dismissToast(id), AUTO_DISMISS_MS);
    return { destroy: () => clearTimeout(timer) };
  }
</script>

<div class="toasts">
  {#each $toasts as t (t.id)}
    <div class="toast {t.kind}" use:autoDismiss={t.id}>
      <span role={t.kind === 'error' ? 'alert' : 'status'}>{t.text}</span>
      <button onclick={() => dismissToast(t.id)} title="Dismiss">×</button>
    </div>
  {/each}
</div>
