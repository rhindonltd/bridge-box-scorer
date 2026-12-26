"use client";

import { Fragment } from "react";
import { Menu, Transition } from "@headlessui/react";
import type { Network } from "@/model/network";

/** Signal strength thresholds (percent) at which each of the four bars lights. */
const SIGNAL_BAR_THRESHOLDS = [25, 50, 75, 100];

/** Four bars showing a network's signal strength (0–100). */
function SignalBars({ signal }: { signal: number }) {
  return (
    <div className="inline-flex ml-2">
      {SIGNAL_BAR_THRESHOLDS.map((threshold) => (
        <span
          key={threshold}
          className={`inline-block w-1 h-3 mr-0.5 rounded-sm ${
            signal >= threshold ? "bg-blue-500" : "bg-gray-300"
          }`}
        />
      ))}
    </div>
  );
}

export interface NetworkPickerProps {
  /** The networks in range, from the latest scan. */
  networks: Network[];
  /** The chosen network, or null before one is chosen. */
  selected: Network | null;
  onSelect: (ssid: string) => void;
}

/** A dropdown of nearby WiFi networks, each with its signal strength. */
export function NetworkPicker({
  networks,
  selected,
  onSelect,
}: NetworkPickerProps) {
  return (
    <Menu as="div" className="relative">
      <Menu.Button className="w-full p-3 border-2 border-gray-300 rounded-xl text-left focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500">
        {selected ? (
          <div className="flex justify-between items-center">
            <span>{selected.ssid}</span>
            <SignalBars signal={selected.signal} />
          </div>
        ) : (
          "-- Select WiFi --"
        )}
      </Menu.Button>

      <Transition
        as={Fragment}
        enter="transition ease-out duration-100"
        enterFrom="transform opacity-0 scale-95"
        enterTo="transform opacity-100 scale-100"
        leave="transition ease-in duration-75"
        leaveFrom="transform opacity-100 scale-100"
        leaveTo="transform opacity-0 scale-95"
      >
        <Menu.Items className="absolute z-10 mt-1 w-full bg-white border-2 border-gray-300 rounded-xl shadow-lg max-h-60 overflow-auto">
          {networks.map((network) => (
            <Menu.Item key={network.ssid}>
              {({ active }) => (
                <div
                  onClick={() => onSelect(network.ssid)}
                  className={`flex justify-between items-center px-4 py-2 cursor-pointer ${
                    active ? "bg-blue-100" : ""
                  }`}
                >
                  <span>{network.ssid}</span>
                  <SignalBars signal={network.signal} />
                </div>
              )}
            </Menu.Item>
          ))}
        </Menu.Items>
      </Transition>
    </Menu>
  );
}
