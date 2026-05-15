// Re-export a project-specific useActor that automatically passes the backend createActor factory.
// This matches the old inline hook API: { actor: Backend | null, isFetching: boolean }
import { useActor as _useActor } from "@caffeineai/core-infrastructure";
import { createActor } from "../backend";

export function useActor() {
  return _useActor(createActor);
}
