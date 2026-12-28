"use client";

import { useEffect } from "react";
import { Moon, Sun } from "lucide-react";
import { updateSettings, useSettings } from "@/lib/settings";
import { IconButton } from "./ui";

export function ThemeToggle() {
  const { theme } = useSettings();

  useEffect(() => {
    if (theme) document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  const toggle = () =>
    updateSettings({
      theme: document.documentElement.classList.contains("dark") ? "light" : "dark",
    });

  return (
    <IconButton label="Switch between light and dark" onClick={toggle}>
      <Moon className="dark:hidden" />
      <Sun className="hidden dark:block" />
    </IconButton>
  );
}
