import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export const useJoinCacheStore = create(persist((set, get) => ({
  entries: {},
  setJoinState: (userId, activityId, status) => set((state) => ({
    entries: { ...state.entries, [`${userId}:${activityId}`]: { status, at: Date.now() } },
  })),
  getJoinState: (userId, activityId) => get().entries[`${userId}:${activityId}`]?.status || null,
  clearForUser: (userId) => set((state) => ({
    entries: Object.fromEntries(Object.entries(state.entries).filter(([k]) => !k.startsWith(`${userId}:`))),
  })),
}), { name: 'ay-join-cache' }))
