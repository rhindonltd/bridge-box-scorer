"use client";

import { useState, type ReactNode } from "react";
import { Modal, ModalDescription, ModalTitle } from "@/components/common/Modal";
import { Info } from "lucide-react";
import Button from "@/components/common/Button";

/**
 * A column heading in the Swiss odd-field plan table (e.g. "Bye", "Half
 * matches"), with an info button beside it. The button opens a dialog that
 * explains what choosing that option for a round means, so the table itself
 * stays compact.
 */
export function OddRoundOptionInfo({
  option,
  children,
}: {
  /** The option's name: the column heading and the dialog title. */
  option: string;
  /** The explanation shown in the dialog. */
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  return (
    <>
      <span className="inline-flex items-center gap-1">
        {option}
        <button
          type="button"
          aria-label={`What does ${option} mean?`}
          onClick={() => setOpen(true)}
          className="-m-1.5 rounded-full p-1.5 text-gray-500 hover:text-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          <Info className="h-4 w-4" aria-hidden="true" />
        </button>
      </span>

      <Modal open={open} onClose={close}>
        <ModalTitle className="text-lg font-semibold text-gray-900">
          {option}
        </ModalTitle>
        <ModalDescription
          as="div"
          className="mt-3 space-y-2 text-sm font-normal text-gray-700"
        >
          {children}
        </ModalDescription>
        <div className="mt-6 flex">
          <Button value="OK" onClick={close} />
        </div>
      </Modal>
    </>
  );
}
