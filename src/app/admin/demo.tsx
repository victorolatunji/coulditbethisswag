"use client";

import { createContext, useContext } from "react";

// true on the admin demo (sample data): buttons say so instead of saving
const Demo = createContext(false);

export function DemoProvider({ on, children }: { on: boolean; children: React.ReactNode }) {
  return <Demo.Provider value={on}>{children}</Demo.Provider>;
}

export const useDemo = () => useContext(Demo);
export const DEMO_NOTE = "Demo: nothing is saved.";
