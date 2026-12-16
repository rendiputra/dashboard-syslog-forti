import { useId, type ReactNode } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface MegaDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  className?: string;
}

/** Generic Radix dialog for forms; callers provide labelled fields. */
export function MegaDialog({ open, onOpenChange, title, description, children, className }: MegaDialogProps) {
  const descriptionId = useId();
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-overlay-scrim" />
        <DialogPrimitive.Content
          className={cn(
            "fixed left-1/2 top-1/2 z-50 grid max-h-screen w-full max-w-lg -translate-x-1/2 -translate-y-1/2 gap-4 overflow-y-auto rounded-xl border border-border bg-surface-dialog p-6 text-foreground shadow-lg",
            className,
          )}
          aria-describedby={descriptionId}
        >
          <div className="pr-12">
            <DialogPrimitive.Title className="type-card-title text-balance">{title}</DialogPrimitive.Title>
            <DialogPrimitive.Description
              id={descriptionId}
              className={description ? "mt-1 text-sm text-muted-foreground text-pretty" : "sr-only"}
            >
              {description ?? "Dialog details"}
            </DialogPrimitive.Description>
          </div>
          <DialogPrimitive.Close asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Close dialog"
              className="absolute right-3 top-3"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </Button>
          </DialogPrimitive.Close>
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
