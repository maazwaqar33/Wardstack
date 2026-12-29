import * as Tooltip from "@radix-ui/react-tooltip";
import * as Dialog from "@radix-ui/react-dialog";
import {
  useLayoutEffect,
  useRef,
  type ReactNode,
  type ReactElement,
} from "react";
import { ArrowLeft, X } from "lucide-react";

export function Tip({
  label,
  children,
}: {
  label: string;
  children: ReactElement;
}) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content sideOffset={6} className="tip">
          {label}
          <Tooltip.Arrow />
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
export function Modal({
  title,
  close,
  escape,
  children,
  variant = "",
  back,
  controls,
}: {
  title: string;
  close: () => void;
  escape?: () => void;
  children: ReactNode;
  variant?: string;
  controls?: ReactNode;
  back?: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (heading.current) {
      heading.current.closest("[role=dialog]")?.scrollTo(0, 0);
      const field = heading.current
        .closest("[role=dialog]")
        ?.querySelector<HTMLInputElement>(".field input");
      (field ?? heading.current).focus({ preventScroll: true });
    }
  }, [title]);
  return (
    <Dialog.Root
      open
      onOpenChange={(o) => {
        if (!o) close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content
          className={"modal " + variant}
          aria-describedby={undefined}
          onEscapeKeyDown={
            escape
              ? (e) => {
                  e.preventDefault();
                  escape();
                }
              : undefined
          }
          onCloseAutoFocus={(e) => e.preventDefault()}
          onOpenAutoFocus={(e) => {
            const search =
              e.currentTarget instanceof HTMLElement
                ? e.currentTarget.querySelector<HTMLInputElement>(
                    ".field input",
                  )
                : null;
            if (search) {
              e.preventDefault();
              search.focus({ preventScroll: true });
            } else if (variant === "detail") {
              e.preventDefault();
              heading.current?.focus({ preventScroll: true });
            }
          }}
        >
          <div className="modal-heading">
            {back && (
              <button className="icon" aria-label="Back" onClick={back}>
                <ArrowLeft size={18} />
              </button>
            )}
            <Dialog.Title ref={heading} tabIndex={-1}>
              {title}
            </Dialog.Title>
            {controls}
            <Dialog.Close className="icon" aria-label="Close">
              <X size={18} />
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export function Skeleton() {
  return (
    <div role="status" className="skeleton" aria-label="Loading sample data">
      <div />
      <div />
      <div />
    </div>
  );
}
