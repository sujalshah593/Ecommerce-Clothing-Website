import { useLayoutEffect, useRef } from "react";

export default function AdminDialog({ label, onDismiss, children, drawer = false, busy = false }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className={drawer ? "admin-dialog admin-drawer" : "admin-dialog"}
      aria-label={label}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onDismiss();
      }}
      onClick={(event) => {
        if (!busy && event.target === event.currentTarget) onDismiss();
      }}
    >
      {children}
    </dialog>
  );
}
