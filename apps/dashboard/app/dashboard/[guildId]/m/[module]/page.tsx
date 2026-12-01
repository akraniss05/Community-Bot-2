"use client";
import { use } from "react";
import { MODULE_MAP } from "@liverylab/shared";
import { ModuleForm } from "@/components/module-form";
import { Empty } from "@/components/ui";

export default function P({ params }: { params: Promise<{ module: string }> }) {
  const { module } = use(params);
  if (!MODULE_MAP.has(module)) return <Empty title="Unbekanntes Modul" />;
  return <ModuleForm key={module} moduleId={module} />;
}
