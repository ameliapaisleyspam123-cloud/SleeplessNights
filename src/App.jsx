import React from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import Layout from "@/components/Layout";
import CampaignLobby from "@/pages/CampaignLobby";
import Home from "@/pages/Home";
import Characters from "@/pages/Characters";
import Chat from "@/pages/Chat";
import Lore from "@/pages/Lore";
import Notes from "@/pages/Notes";
import Broadcast from "@/pages/Broadcast";
import DmVault from "@/pages/DmVault";
import Documents from "@/pages/Documents";
import Timeline from "@/pages/Timeline";
import Shop from "@/pages/Shop";
import InitiativePopout from "@/pages/InitiativePopout";
import DicePopout from "@/pages/DicePopout";
import PageNotFound from "@/lib/PageNotFound";

function AppRoutes() {
  return (
    <Routes>
      <Route path="/campaign" element={<CampaignLobby />} />
      <Route path="/initiative-popout" element={<InitiativePopout />} />
      <Route path="/dice-popout" element={<DicePopout />} />
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="characters" element={<Characters />} />
        <Route path="chat" element={<Chat />} />
        <Route path="lore" element={<Lore />} />
        <Route path="notes" element={<Notes />} />
        <Route path="timeline" element={<Timeline />} />
        <Route path="shop" element={<Shop />} />
        <Route path="broadcast" element={<Broadcast />} />
        <Route path="vault" element={<DmVault />} />
        <Route path="documents" element={<Documents />} />
      </Route>
      <Route path="/home" element={<Navigate to="/" replace />} />
      <Route path="*" element={<PageNotFound />} />
    </Routes>
  );
}

export default function App() {
  return (
    <div className="flex h-dvh flex-col">
      <section
        aria-label="Website status"
        className="shrink-0 border-b border-amber-800 bg-amber-100 px-4 py-2 text-center text-sm text-amber-950"
      >
        <p className="font-semibold">Google sign-in is available</p>
        <p>Sign-up and password-reset emails are temporarily unavailable. Use Google with your existing campaign email.</p>
      </section>
      <div className="relative min-h-0 flex-1 overflow-auto [transform:translateZ(0)] [&>.h-screen]:h-full [&>.min-h-screen]:min-h-full [&_aside.h-screen]:h-full">
        <AppRoutes />
      </div>
    </div>
  );
}
