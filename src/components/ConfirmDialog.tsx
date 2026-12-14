import { AlertTriangle } from 'lucide-react';
import { Button, Modal } from './ui';

// Shared confirmation dialog for destructive or hard-to-undo actions
// (removes, releases, approvals). Blocks on an explicit user choice.

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  variant?: 'danger' | 'primary' | 'success';
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  variant = 'danger',
  busy,
  onConfirm,
  onCancel
}: ConfirmDialogProps) {
  return (
    <Modal open={open} onClose={onCancel} title={title}>
      <div className="space-y-4">
        <div className="flex items-start gap-3">
          {variant === 'danger' && <AlertTriangle size={20} className="mt-0.5 shrink-0 text-amber-400" />}
          <p className="text-sm text-slate-200">{message}</p>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onCancel} disabled={busy}>Cancel</Button>
          <Button variant={variant} onClick={onConfirm} disabled={busy}>{confirmLabel}</Button>
        </div>

      </div>
    </Modal>
  );
}
