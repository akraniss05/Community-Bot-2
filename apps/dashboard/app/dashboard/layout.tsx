import { SessionGate } from "@/components/session";
export default function L({ children }: { children: React.ReactNode }) { return <SessionGate>{children}</SessionGate>; }
