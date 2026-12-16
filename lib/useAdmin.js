"use client";

import { useEffect, useState } from "react";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";

// Mengembalikan: "checking" | "ok" | "anon" | "denied"
export function useAdmin() {
  const [state, setState] = useState("checking");

  useEffect(() => {
    return onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setState("anon");
        return;
      }
      const snap = await getDoc(doc(db, "admins", user.uid));
      if (!snap.exists()) {
        setState("denied");
        await signOut(auth);
        return;
      }
      setState("ok");
    });
  }, []);

  return state;
}
