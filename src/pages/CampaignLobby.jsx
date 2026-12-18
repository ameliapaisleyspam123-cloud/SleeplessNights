import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { appClient } from "@/api/appClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ArrowRight, Check, Copy, Dices, LogIn, RefreshCw, Shield, Swords, UserPlus } from "lucide-react";
import { defaultReputation } from "@/lib/reputation";

const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const MAX_CAMPAIGN_PLAYERS = 18;

function normalizeEmail(email = "") {
  return email.trim().toLowerCase();
}

function uniqueEmails(emails = []) {
  return [...new Set(emails.map(normalizeEmail).filter(Boolean))];
}

function makeCode() {
  return Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");
}

function Field({ label, children }) {
  return (
    <div>
      <Label className="text-base text-foreground font-semibold">{label}</Label>
      <div className="mt-2">{children}</div>
    </div>
  );
}

function CopyButton({ value }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard?.writeText(value);
        setCopied(true);
        setTimeout(() => setCopied(false), 1400);
      }}
      className="inline-flex items-center gap-1 text-xs text-accent hover:text-foreground"
    >
      {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
      {copied ? "Copied" : "Copy"}
    </button>
  );
}

function CodeCard({ label, value }) {
  return (
    <div className="border border-border bg-background/55 rounded-sm px-4 py-4 min-w-0">
      <div className="text-[11px] uppercase tracking-[0.24em] text-accent mb-2">{label}</div>
      <div className="flex items-center justify-between gap-3">
        <div className="font-mono text-xl font-bold tracking-[0.16em] text-foreground">{value}</div>
        <CopyButton value={value} />
      </div>
    </div>
  );
}

export default function CampaignLobby() {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [campaigns, setCampaigns] = useState([]);
  const [yourCampaigns, setYourCampaigns] = useState([]);
  const [openingCampaign, setOpeningCampaign] = useState(false);
  const [settingPassword, setSettingPassword] = useState(false);
  const [newAccountPassword, setNewAccountPassword] = useState("");
  const [repeatAccountPassword, setRepeatAccountPassword] = useState("");
  const [savingAccountPassword, setSavingAccountPassword] = useState(false);
  const [mode, setMode] = useState("join");
  const [accountMode, setAccountMode] = useState("create");
  const [campaignName, setCampaignName] = useState("Sleepless Nights");
  const [description, setDescription] = useState("");
  const [displayName, setDisplayName] = useState("Player");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [keepSignedIn, setKeepSignedIn] = useState(true);
  const [joinCode, setJoinCode] = useState("");
  const [dmCode, setDmCode] = useState(() => makeCode());
  const [playerCode, setPlayerCode] = useState(() => makeCode());
  const [message, setMessage] = useState("");
  const [googleSignInPending, setGoogleSignInPending] = useState(false);
  const [syncStatus, setSyncStatus] = useState(null);
  const recoveryRequested = new URLSearchParams(window.location.search).get("reset") === "1";

  const load = async () => {
    const [me, allCampaigns] = await Promise.all([appClient.auth.me().catch(() => null), appClient.entities.Campaign.list("-created_date", 100)]);
    setSyncStatus(appClient.system.getSyncStatus());
    setUser(me);
    setCampaigns(allCampaigns);
    if (me) {
      try {
        setYourCampaigns(await appClient.auth.listCampaignChoices());
      } catch (error) {
        setMessage(error.message || "Unable to load your campaign list.");
      }
    } else {
      setYourCampaigns([]);
    }
    if (me && !recoveryRequested) {
      setEmail(me.email || "");
      setDisplayName(me.display_name || me.full_name || "Player");
      setAccountMode("signed-in");
    }
    return me;
  };

  useEffect(() => {
    if (recoveryRequested) {
      setAccountMode("reset");
      return;
    }
    const remembered = appClient.auth.rememberedAccount();
    if (remembered) {
      setEmail(remembered.email || "");
      setDisplayName(remembered.display_name || remembered.email || "Player");
      setKeepSignedIn(true);
      setAccountMode("sign-in");
    }
    const search = new URLSearchParams(window.location.search);
    if (search.get("google") !== "1") {
      load();
      return;
    }
    load()
      .then((me) => {
        if (!me) {
          const status = appClient.system.getSyncStatus();
          if (status.connected) {
            setMessage("This Google account has no campaign profile. Choose the Google account with your campaign email or contact your DM.");
          } else if (status.requiresSignIn) {
            setMessage("Google sign-in did not complete. Please try again.");
          }
        }
      })
      .catch(() => setMessage("Unable to load your campaign after Google sign-in. Please try again."))
      .finally(() => {
        search.delete("google");
        search.delete("error");
        search.delete("error_code");
        search.delete("error_description");
        const query = search.toString();
        window.history.replaceState(window.history.state, "", window.location.pathname + (query ? "?" + query : ""));
      });
  }, []);

  const joinPreviewCampaign = useMemo(() => {
    const code = joinCode.trim().toUpperCase();
    if (!code) return null;
    return campaigns.find((item) => item.dm_code === code || item.player_code === code) || null;
  }, [campaigns, joinCode]);

  const loginDetails = () => ({
    email: user?.email || email.trim().toLowerCase(),
    display_name: displayName.trim() || user?.display_name || user?.full_name || email.trim().toLowerCase(),
  });

  const handleAccountSubmit = async (event) => {
    event.preventDefault();
    setMessage("");
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = displayName.trim() || cleanEmail;

    if (!cleanEmail) {
      setMessage("Enter an email for your account.");
      return;
    }

    try {
      const nextUser =
        accountMode === "create"
          ? await appClient.auth.createAccount({
              email: cleanEmail,
              password,
              full_name: cleanName,
              display_name: cleanName,
              keepSignedIn,
            })
          : await appClient.auth.login({
              email: cleanEmail,
              password,
              full_name: cleanName,
              display_name: cleanName,
              keepSignedIn,
            });

      setUser(nextUser);
      setDisplayName(nextUser.display_name || nextUser.full_name || cleanName);
      setPassword("");
      setConfirmPassword("");
      setAccountMode("signed-in");
      await load();
    } catch (error) {
      setMessage(error.message || "Something went wrong with your account.");
    }
  };

  const createAccount = async (event) => {
    if (accountMode === "create" && password !== confirmPassword) {
      event.preventDefault();
      setMessage("Passwords need to match.");
      return;
    }
    await handleAccountSubmit(event);
  };

  const requestPasswordReset = async (event) => {
    event.preventDefault();
    setMessage("");
    try {
      await appClient.auth.requestPasswordReset(email);
      setMessage("Check your email for a secure password-reset link.");
    } catch (error) {
      setMessage(error.message || "Unable to send a password-reset email.");
    }
  };

  const signInWithGoogle = async () => {
    setMessage("");
    setGoogleSignInPending(true);
    try {
      await appClient.auth.signInWithGoogle();
    } catch (error) {
      setMessage(error.message || "Unable to start Google sign-in.");
      setGoogleSignInPending(false);
    }
  };

  const saveRecoveredPassword = async (event) => {
    event.preventDefault();
    setMessage("");
    if (password !== confirmPassword) {
      setMessage("Passwords need to match.");
      return;
    }
    try {
      await appClient.auth.updatePassword(password);
      window.history.replaceState({}, "", "/campaign");
      setPassword("");
      setConfirmPassword("");
      setMessage("Your password has been updated. You are signed in.");
      await load();
      setAccountMode("signed-in");
    } catch (error) {
      setMessage(error.message || "Unable to update the password.");
    }
  };

  const saveAccountPassword = async (event) => {
    event.preventDefault();
    setMessage("");
    if (newAccountPassword !== repeatAccountPassword) {
      setMessage("Passwords need to match.");
      return;
    }
    setSavingAccountPassword(true);
    try {
      await appClient.auth.setAccountPassword(user.email, newAccountPassword);
      setNewAccountPassword("");
      setRepeatAccountPassword("");
      setSettingPassword(false);
      setMessage("Password saved. You can now sign in with your email and this password.");
    } catch (error) {
      setMessage(error.message || "Unable to set the account password.");
    } finally {
      setSavingAccountPassword(false);
    }
  };

  const enterCampaign = async (campaign) => {
    if (openingCampaign) return;
    setOpeningCampaign(true);
    setMessage("");
    try {
      await appClient.auth.switchCampaign(campaign.id);
      navigate("/");
    } catch (error) {
      setMessage(error.message || "Unable to open that campaign.");
    } finally {
      setOpeningCampaign(false);
    }
  };

  const createCampaign = async () => {
    setMessage("");
    const login = loginDetails();
    if (!login.email) {
      setMessage("Create or sign in to an account first.");
      return;
    }
    const campaign = await appClient.entities.Campaign.create({
      name: campaignName.trim() || "Sleepless Nights",
      description: description.trim(),
      dm_code: dmCode,
      player_code: playerCode,
      dm_email: login.email,
      player_emails: [],
      active: true,
      reputation: defaultReputation,
    });
    await enterCampaign(campaign);
  };

  const joinCampaign = async () => {
    setMessage("");
    const login = loginDetails();
    if (!login.email) {
      setMessage("Create or sign in to an account before joining.");
      return;
    }

    const code = joinCode.trim().toUpperCase();
    const campaign = campaigns.find((item) => item.dm_code === code || item.player_code === code);
    if (!campaign) {
      setMessage("No campaign found with that code.");
      return;
    }

    const role = campaign.dm_code === code ? "dm" : "player";
    const playerEmails = uniqueEmails(campaign.player_emails || []);
    if (role === "player" && !playerEmails.includes(login.email) && playerEmails.length >= MAX_CAMPAIGN_PLAYERS) {
      setMessage(`This campaign already has the maximum of ${MAX_CAMPAIGN_PLAYERS} players.`);
      return;
    }
    if (role === "player" && !playerEmails.includes(login.email)) {
      await appClient.entities.Campaign.update(campaign.id, {
        player_emails: [...playerEmails, login.email],
      });
    } else if (role === "player" && playerEmails.length !== (campaign.player_emails || []).length) {
      await appClient.entities.Campaign.update(campaign.id, { player_emails: playerEmails });
    }

    await enterCampaign(campaign);
  };

  const regenerateCodes = () => {
    setDmCode(makeCode());
    setPlayerCode(makeCode());
  };

  return (
    <main className="min-h-screen parchment flex justify-center px-5 py-10">
      <div className="w-full max-w-[560px]">
        <header className="text-center mb-8">
          <div className="mx-auto w-20 h-20 rounded-sm bg-primary text-primary-foreground flex items-center justify-center sculk-glow mb-5">
            <Swords className="w-9 h-9" strokeWidth={1.8} />
          </div>
          <h1 className="font-display text-4xl md:text-5xl leading-tight text-foreground">The Grimoire</h1>
          <p className="text-muted-foreground text-lg mt-2">Your D&D campaign hub</p>
        </header>

        {!user && accountMode !== "reset" && (
          <div className="themed-notice mb-6 rounded-sm border p-4">
            <div className="flex items-start gap-3">
              <Shield className="mt-0.5 h-5 w-5 shrink-0 text-accent" />
              <div className="min-w-0 flex-1">
                <div className="font-semibold">Use the email already on your campaign</div>
                <p className="mt-1 text-sm leading-relaxed">
                  To access an existing campaign with Google, choose the account that matches your campaign email.
                </p>
                <div className="mt-3 flex flex-wrap gap-3 text-sm">
                  <button type="button" onClick={() => setAccountMode("forgot")} className="font-semibold text-accent hover:text-foreground">
                    Reset password
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {syncStatus && !syncStatus.connected && !syncStatus.requiresSignIn && (
          <div className="themed-notice themed-notice--danger mb-6 rounded-sm border p-3 text-sm" role="status">
            <div className="font-semibold">Shared storage is offline</div>
            <div className="mt-1">{syncStatus.message}</div>
          </div>
        )}

        <section className="mb-10">
          <div className="text-[11px] uppercase tracking-[0.28em] text-muted-foreground mb-3">Secure Account</div>
          <div className="border border-border bg-card/70 rounded-sm p-4 md:p-5">
            {accountMode === "reset" ? (
              <form onSubmit={saveRecoveredPassword} className="space-y-4">
                <div>
                  <div className="text-lg font-semibold text-foreground">Choose a new password</div>
                  <p className="mt-1 text-sm text-muted-foreground">This secure recovery link verifies your email with Supabase.</p>
                </div>
                <Field label="New Password">
                  <Input type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 8 characters" autoComplete="new-password" />
                </Field>
                <Field label="Confirm New Password">
                  <Input type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="Repeat your new password" autoComplete="new-password" />
                </Field>
                <Button className="w-full h-12 text-base" type="submit">Save New Password</Button>
              </form>
            ) : accountMode === "forgot" ? (
              <form onSubmit={requestPasswordReset} className="space-y-4">
                <div>
                  <div className="text-lg font-semibold text-foreground">Reset your password</div>
                  <p className="mt-1 text-sm text-muted-foreground">We’ll send a secure recovery link to your verified email.</p>
                </div>
                <Field label="Email">
                  <Input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" autoComplete="email" />
                </Field>
                <Button className="w-full h-12 text-base" type="submit">Send Recovery Link</Button>
                <Button className="w-full" type="button" variant="outline" onClick={() => setAccountMode("sign-in")}>Back to Sign In</Button>
              </form>
            ) : user ? (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-lg font-semibold text-foreground truncate">{user.display_name || user.full_name || "Adventurer"}</div>
                    <div className="text-sm text-muted-foreground truncate">{user.email}</div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" onClick={() => {
                      setNewAccountPassword("");
                      setRepeatAccountPassword("");
                      setSettingPassword(!settingPassword);
                    }} disabled={savingAccountPassword}>
                      {settingPassword ? "Cancel" : "Set a password"}
                    </Button>
                    <Button variant="outline" onClick={() => appClient.auth.logout()} disabled={savingAccountPassword}>
                      Sign Out
                    </Button>
                  </div>
                </div>
                {settingPassword && (
                  <form onSubmit={saveAccountPassword} className="space-y-3 border-t border-border pt-4">
                    <p className="text-sm text-muted-foreground">Use this password with your campaign email on future visits.</p>
                    <label className="block space-y-1 text-sm">
                      <span>New password</span>
                      <Input type="password" autoComplete="new-password" minLength={8} required value={newAccountPassword} onChange={(event) => setNewAccountPassword(event.target.value)} />
                    </label>
                    <label className="block space-y-1 text-sm">
                      <span>Confirm new password</span>
                      <Input type="password" autoComplete="new-password" minLength={8} required value={repeatAccountPassword} onChange={(event) => setRepeatAccountPassword(event.target.value)} />
                    </label>
                    <Button type="submit" disabled={savingAccountPassword}>{savingAccountPassword ? "Saving…" : "Save password"}</Button>
                  </form>
                )}
              </div>
            ) : (
              <form onSubmit={createAccount} className="space-y-4">
                <Button
                  type="button"
                  variant="outline"
                  className="w-full h-12 text-base"
                  onClick={signInWithGoogle}
                  disabled={googleSignInPending}
                >
                  {googleSignInPending ? "Opening Google…" : "Continue with Google"}
                </Button>
                <div className="grid grid-cols-2 border border-border rounded-sm overflow-hidden">
                  <button type="button" onClick={() => setAccountMode("create")} className={`h-11 text-sm font-semibold transition-colors ${accountMode === "create" ? "bg-primary text-primary-foreground" : "bg-background/35 text-muted-foreground hover:text-foreground"}`}>
                    Create
                  </button>
                  <button type="button" onClick={() => setAccountMode("sign-in")} className={`h-11 text-sm font-semibold transition-colors ${accountMode === "sign-in" ? "bg-primary text-primary-foreground" : "bg-background/35 text-muted-foreground hover:text-foreground"}`}>
                    Sign In
                  </button>
                </div>

                <Field label="Display Name">
                  <Input value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="Amelia" />
                </Field>
                <Field label="Email">
                  <Input value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" />
                </Field>
                <Field label="Password">
                  <Input type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Choose a password" />
                </Field>
                {accountMode === "create" && (
                  <Field label="Confirm Password">
                    <Input type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="Confirm your password" />
                  </Field>
                )}
                <button
                  type="button"
                  onClick={() => setKeepSignedIn((value) => !value)}
                  className={`w-full h-11 rounded-sm border flex items-center justify-center gap-2 text-sm font-semibold transition-colors ${
                    keepSignedIn ? "border-accent bg-accent/10 text-accent" : "border-border bg-background/35 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Check className={`w-4 h-4 ${keepSignedIn ? "opacity-100" : "opacity-30"}`} />
                  Keep me signed in
                </button>
                <Button className="w-full h-12 text-base" type="submit">
                  {accountMode === "create" ? <UserPlus className="w-5 h-5" /> : <LogIn className="w-5 h-5" />}
                  {accountMode === "create" ? "Create Account" : "Sign In"}
                </Button>
                {accountMode === "sign-in" && (
                  <button type="button" onClick={() => setAccountMode("forgot")} className="w-full text-sm text-accent hover:text-foreground">
                    Forgot your password?
                  </button>
                )}
              </form>
            )}
          </div>
          {message && <div className="themed-notice mt-4 rounded-sm border p-3 text-sm" role="status">{message}</div>}
        </section>

        {user && (
          <section className="mb-10">
            <div className="text-[11px] uppercase tracking-[0.28em] text-muted-foreground mb-3">Your Campaigns</div>
          <div className="space-y-2.5">
            {yourCampaigns.length === 0 && (
              <div className="border border-border bg-card/70 rounded-sm p-4 text-sm text-muted-foreground">No campaigns yet. Create one or enter a code below.</div>
            )}
            {yourCampaigns.map((campaign) => {
              const role = campaign.access_role === "admin" ? "Admin" : campaign.access_role === "dm" ? "Dungeon Master" : "Player";
              return (
                <button key={campaign.id} type="button" onClick={() => enterCampaign(campaign)} disabled={openingCampaign} className="w-full border border-border bg-card/70 hover:border-accent/60 hover:bg-secondary/70 rounded-sm p-4 text-left transition-colors flex items-center gap-4 disabled:opacity-70">
                  <div className="min-w-0 flex-1">
                    <div className="text-lg font-semibold text-foreground leading-snug">{campaign.name}</div>
                    <div className="text-sm text-muted-foreground mt-0.5">{role}</div>
                    {campaign.description?.trim() && (
                      <p className="text-sm text-muted-foreground mt-2 line-clamp-2">{campaign.description}</p>
                    )}
                  </div>
                  <ArrowRight className="w-5 h-5 text-muted-foreground shrink-0" />
                </button>
              );
            })}
          </div>
          </section>
        )}

        {user && (
          <>
            <div className="grid grid-cols-2 border border-border rounded-sm overflow-hidden mb-8">
              <button onClick={() => setMode("join")} className={`h-12 text-base font-semibold transition-colors ${mode === "join" ? "bg-primary text-primary-foreground" : "bg-card/50 text-muted-foreground hover:text-foreground"}`}>
                Join Campaign
              </button>
              <button onClick={() => setMode("create")} className={`h-12 text-base font-semibold transition-colors ${mode === "create" ? "bg-primary text-primary-foreground" : "bg-card/50 text-muted-foreground hover:text-foreground"}`}>
                Create Campaign
              </button>
            </div>

            <div className="space-y-5">
              <div className="border border-border bg-card/50 rounded-sm p-4 text-sm text-muted-foreground">
                Campaign access will use <span className="text-foreground font-medium">{user.display_name || user.full_name}</span> at <span className="text-foreground font-medium">{user.email}</span>.
              </div>

              {mode === "join" ? (
                <>
                  <Field label="Enter Code">
                    <Input value={joinCode} onChange={(event) => setJoinCode(event.target.value.toUpperCase())} placeholder="ABCXYZ" className="text-center font-mono tracking-[0.35em] uppercase" />
                  </Field>
                  {joinPreviewCampaign && (
                    <div className="border border-border bg-card/70 rounded-sm p-4">
                      <div className="text-[10px] uppercase tracking-[0.24em] text-accent mb-1">Campaign Preview</div>
                      <div className="text-lg font-semibold text-foreground">{joinPreviewCampaign.name}</div>
                      <div className="text-xs text-muted-foreground mt-1">
                        Players: {uniqueEmails(joinPreviewCampaign.player_emails || []).length}/{MAX_CAMPAIGN_PLAYERS}
                      </div>
                      {joinPreviewCampaign.description?.trim() ? (
                        <p className="text-sm text-muted-foreground mt-2 whitespace-pre-wrap">{joinPreviewCampaign.description}</p>
                      ) : (
                        <p className="text-sm text-muted-foreground mt-2 italic">No description provided.</p>
                      )}
                    </div>
                  )}
                  <p className="text-sm text-muted-foreground">DM code joins as Dungeon Master. Player code joins as a Player.</p>
                  <Button className="w-full h-12 text-base" onClick={joinCampaign}>
                    <Dices className="w-5 h-5" /> Enter the Realm
                  </Button>
                </>
              ) : (
                <>
                  <Field label="Campaign Name">
                    <Input value={campaignName} onChange={(event) => setCampaignName(event.target.value)} placeholder="The Curse of Strahd..." />
                  </Field>
                  <Field label="Description (optional)">
                    <Textarea value={description} onChange={(event) => setDescription(event.target.value)} placeholder="A gothic horror adventure..." className="min-h-[74px]" />
                  </Field>
                  <div className="grid grid-cols-2 gap-4">
                    <CodeCard label="DM Code" value={dmCode} />
                    <CodeCard label="Player Code" value={playerCode} />
                  </div>
                  <Button variant="outline" className="w-full h-10" onClick={regenerateCodes}>
                    <RefreshCw className="w-4 h-4" /> Regenerate Codes
                  </Button>
                  <Button className="w-full h-12 text-base" onClick={createCampaign}>
                    <Shield className="w-5 h-5" /> Forge Campaign
                  </Button>
                </>
              )}
            </div>
          </>
        )}

      </div>
    </main>
  );
}
