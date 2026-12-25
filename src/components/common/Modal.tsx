"use client";
import { Fragment, type ReactNode } from "react";
import {
  Description,
  Dialog,
  DialogPanel,
  DialogTitle,
  Transition,
  TransitionChild,
} from "@headlessui/react";

/** The standard dialog card: a small white panel with padding. */
const CARD = "w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl";

export type ModalProps = {
  /** Whether the dialog is showing. */
  open: boolean;
  /** Called when the user dismisses it: Escape, or a tap outside the panel. */
  onClose: () => void;
  /**
   * Classes for the panel, replacing the standard card (e.g. a larger,
   * scrolling panel for a long body).
   */
  panelClassName?: string;
  children: ReactNode;
};

/**
 * The app's modal dialog: a dimmed backdrop and a centred panel that fade and
 * scale in and out. A panel taller than the screen scrolls. Name it with {@link ModalTitle} inside the panel.
 *
 * Both the backdrop and the panel are transition children. Without one on
 * the panel the dialog never finishes closing and leaves an empty panel on
 * screen, which is why every dialog goes through this component.
 */
export function Modal({
  open,
  onClose,
  panelClassName = CARD,
  children,
}: ModalProps) {
  return (
    <Transition show={open} as={Fragment}>
      <Dialog onClose={onClose} className="relative z-50">
        <TransitionChild
          as={Fragment}
          enter="ease-out duration-150"
          enterFrom="opacity-0"
          enterTo="opacity-100"
          leave="ease-in duration-100"
          leaveFrom="opacity-100"
          leaveTo="opacity-0"
        >
          <div className="fixed inset-0 bg-black/30" aria-hidden="true" />
        </TransitionChild>
        {/* The layer scrolls, and the centring box is at least its height:
            a short panel stays centred, and a panel taller than the screen
            (a long form on a small phone) starts at the top and scrolls
            instead of being cut off at both ends. */}
        <div className="fixed inset-0 overflow-y-auto">
          <div className="flex min-h-full items-center justify-center p-4">
            <TransitionChild
              as={Fragment}
              enter="ease-out duration-150"
              enterFrom="opacity-0 scale-95"
              enterTo="opacity-100 scale-100"
              leave="ease-in duration-100"
              leaveFrom="opacity-100 scale-100"
              leaveTo="opacity-0 scale-95"
            >
              <DialogPanel className={panelClassName}>{children}</DialogPanel>
            </TransitionChild>
          </div>
        </div>
      </Dialog>
    </Transition>
  );
}

/** The dialog's title: names the dialog for assistive technology. */
export const ModalTitle = DialogTitle;

/** Text describing the dialog, announced with its title. */
export const ModalDescription = Description;
