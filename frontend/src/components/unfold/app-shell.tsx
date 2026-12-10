"use client";

import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { ChevronDown, FolderClosed, LogOut, Plus } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { useAuth } from "@/store/auth";
import { Logo } from "./logo";
import { Button, UserAvatar } from "./ui";
import { SiteFooter } from "./footer";

function UserMenu() {
  const user = useAuth((s) => s.user);
  const logout = useAuth((s) => s.logout);
  const router = useRouter();
  if (!user) return null;
  const signOut = async () => {
    await logout();
    toast.success("You're logged out");
    router.replace("/login");
  };
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button className="flex items-center gap-2 rounded-xl p-1.5 outline-none transition hover:bg-secondary focus-visible:ring-3 focus-visible:ring-ring/30" aria-label="Account menu">
          <UserAvatar name={user.name} small />
          <span className="hidden max-w-40 truncate text-sm font-medium md:block">{user.name.split(" ")[0]}</span>
          <ChevronDown className="hidden size-3.5 text-muted-foreground md:block" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={6}
          className="z-50 min-w-56 rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-float data-[state=open]:animate-in data-[state=open]:fade-in data-[state=open]:zoom-in-95"
        >
          <div className="px-2.5 py-2">
            <p className="truncate text-sm font-semibold">{user.name}</p>
            <p className="truncate text-xs text-muted-foreground">{user.email}</p>
          </div>
          <DropdownMenu.Separator className="my-1 h-px bg-border" />
          <DropdownMenu.Item asChild>
            <Link href="/projects" className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-sm outline-none data-[highlighted]:bg-secondary">
              <FolderClosed className="size-4" />
              My projects
            </Link>
          </DropdownMenu.Item>
          <DropdownMenu.Item
            onSelect={signOut}
            className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-sm outline-none data-[highlighted]:bg-secondary"
          >
            <LogOut className="size-4" />
            Log out
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export function AppShell({ children, workspace = false, footer = false }: { children: ReactNode; workspace?: boolean; footer?: boolean }) {
  const pathname = usePathname();
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="sticky top-0 z-40 border-b border-border/80 bg-background/90 backdrop-blur-xl">
        <div className="mx-auto flex h-[72px] max-w-[1500px] items-center justify-between px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-8">
            <Link href="/projects" aria-label="Unfold projects">
              <Logo />
            </Link>
            <nav className="hidden items-center gap-1 sm:flex" aria-label="Main navigation">
              <Link
                href="/projects"
                className={`rounded-lg px-3 py-2 text-sm font-medium transition ${pathname.startsWith("/projects") ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"}`}
              >
                <span className="flex items-center gap-2">
                  <FolderClosed className="size-4" />
                  Projects
                </span>
              </Link>
            </nav>
          </div>
          <div className="flex items-center gap-2 sm:gap-4">
            {!workspace && (
              <Link href="/projects#new" className="hidden sm:block">
                <Button size="sm">
                  <Plus className="size-4" />
                  New project
                </Button>
              </Link>
            )}
            <div className="hidden h-6 w-px bg-border sm:block" />
            <UserMenu />
          </div>
        </div>
      </header>
      <div className="flex-1">{children}</div>
      {footer && <SiteFooter compact />}
    </div>
  );
}

export function WorkspaceTopbar({ children, title, subtitle }: { children?: ReactNode; title: string; subtitle?: string }) {
  return (
    <div className="border-b border-border bg-card">
      <div className="mx-auto flex min-h-[76px] max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
        <div className="min-w-0">
          <h1 className="text-lg font-semibold tracking-tight">{title}</h1>
          {subtitle && <p className="mt-0.5 truncate text-xs text-muted-foreground">{subtitle}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">{children}</div>
      </div>
    </div>
  );
}
