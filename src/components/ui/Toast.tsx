import { useUi } from "../../stores/ui";

export function Toast() {
  const toast = useUi((s) => s.toast);
  if (!toast) return null;
  return (
    <div role="status" className="pointer-events-none absolute inset-x-0 bottom-28 z-60 flex justify-center px-6">
      <div
        key={toast.id}
        className={`rounded-pill bg-fg px-4 py-2 text-[13.5px] font-medium text-on-accent shadow-lg ${toast.leaving ? "anim-toast-out" : "anim-msg"}`}
      >
        {toast.text}
      </div>
    </div>
  );
}
