"use client";

import { useSyncExternalStore } from "react";
import { KanbanBoard } from "@/components/KanbanBoard";
import { SignInForm } from "@/components/SignInForm";

const SESSION_KEY = "kanban-studio-authenticated";
const AUTH_CHANGE_EVENT = "kanban-auth-change";

const subscribe = (onStoreChange: () => void) => {
  window.addEventListener(AUTH_CHANGE_EVENT, onStoreChange);
  return () => window.removeEventListener(AUTH_CHANGE_EVENT, onStoreChange);
};

const getSnapshot = () => sessionStorage.getItem(SESSION_KEY) === "true";
const getServerSnapshot = () => false;

const updateSession = (isAuthenticated: boolean) => {
  if (isAuthenticated) {
    sessionStorage.setItem(SESSION_KEY, "true");
  } else {
    sessionStorage.removeItem(SESSION_KEY);
  }
  window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
};

export const AuthGate = () => {
  const isAuthenticated = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot
  );

  const signIn = (username: string, password: string) => {
    if (username !== "user" || password !== "password") {
      return false;
    }

    updateSession(true);
    return true;
  };

  const signOut = () => {
    updateSession(false);
  };

  return isAuthenticated ? (
    <KanbanBoard onLogout={signOut} />
  ) : (
    <SignInForm onSignIn={signIn} />
  );
};
