import { create } from 'zustand'

export const useAuthStore = create((set) => ({
  accessToken: null,
  user: null,
  profile: null,
  bootstrapped: false,
  setSession: ({ accessToken, user, profile }) =>
    set((state) => ({
      accessToken: accessToken ?? state.accessToken,
      user: user ?? state.user,
      profile: profile ?? state.profile,
    })),
  setBootstrapped: (value) => set({ bootstrapped: value }),
  clearSession: () => set({ accessToken: null, user: null, profile: null }),
}))
