"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ApiError,
  disconnectGmailConnection,
  isUnauthorizedError,
  listGmailConnections,
  startGmailAuthorization,
  type GmailConnection,
} from "@/lib/api";
import { useAuth } from "@/contexts/auth-context";

const callbackErrors: Record<string, string> = {
  access_denied: "Google access was cancelled. No Gmail account was connected.",
  invalid_state: "This connection request expired or was already used. Start again.",
  missing_scope: "ApplyAI needs read-only Gmail access to import applications.",
  not_authorized: "Only a workspace owner can connect Gmail accounts.",
  refresh_token_missing: "Google did not provide offline access. Please connect the account again.",
  provider_error: "Google could not complete the connection. Please try again.",
};

function GmailIcon() {
  return (
    <svg aria-hidden="true" className="size-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.6">
      <path d="M4.5 6.5 12 12l7.5-5.5" strokeLinecap="round" strokeLinejoin="round" />
      <rect height="13" rx="2" width="17" x="3.5" y="5.5" />
    </svg>
  );
}

function formatDate(value: string | null) {
  if (!value) {
    return "Not available";
  }

  return new Intl.DateTimeFormat("en", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}

export function HrGmailConnectionsPanel({
  canManage,
  companyId,
}: {
  canManage: boolean;
  companyId: number;
}) {
  const { clearSession, token } = useAuth();
  const [connections, setConnections] = useState<GmailConnection[]>([]);
  const [error, setError] = useState("");
  const [callbackError, setCallbackError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [disconnectingId, setDisconnectingId] = useState<number | null>(null);
  const [confirmingId, setConfirmingId] = useState<number | null>(null);

  const load = useCallback(async () => {
    if (!token) {
      return;
    }

    try {
      setConnections(await listGmailConnections(token, companyId));
      setError("");
    } catch (cause) {
      if (isUnauthorizedError(cause)) {
        clearSession();
      } else {
        setError(cause instanceof ApiError ? cause.message : "We couldn't load Gmail connections.");
      }
    } finally {
      setLoading(false);
    }
  }, [clearSession, companyId, token]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  useEffect(() => {
    const url = new URL(window.location.href);
    const status = url.searchParams.get("gmail");

    if (!status) {
      return;
    }

    const reason = url.searchParams.get("reason") ?? "provider_error";

    void Promise.resolve().then(() => {
      if (status === "connected") {
        setNotice("Gmail account connected successfully.");
      } else {
        setCallbackError(callbackErrors[reason] ?? callbackErrors.provider_error);
      }
    });

    url.searchParams.delete("gmail");
    url.searchParams.delete("reason");
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }, []);

  async function connect() {
    if (!token || connecting) {
      return;
    }

    setConnecting(true);
    setError("");
    setCallbackError("");
    setNotice("");

    try {
      const authorizationUrl = await startGmailAuthorization(token, companyId);
      window.location.assign(authorizationUrl);
    } catch (cause) {
      if (isUnauthorizedError(cause)) {
        clearSession();
      } else {
        setError(cause instanceof ApiError ? cause.message : "We couldn't start the Gmail connection.");
      }
      setConnecting(false);
    }
  }

  async function disconnect(connection: GmailConnection) {
    if (!token || disconnectingId !== null) {
      return;
    }

    setDisconnectingId(connection.id);
    setError("");
    setCallbackError("");
    setNotice("");

    try {
      await disconnectGmailConnection(token, companyId, connection.id);
      setConnections((current) => current.filter((item) => item.id !== connection.id));
      setConfirmingId(null);
      setNotice(`${connection.email} was disconnected.`);
    } catch (cause) {
      if (isUnauthorizedError(cause)) {
        clearSession();
      } else {
        setError(cause instanceof ApiError ? cause.message : "We couldn't disconnect this Gmail account.");
      }
    } finally {
      setDisconnectingId(null);
    }
  }

  return (
    <section className="mt-10 border-t border-[#e1ded1] pt-8" aria-labelledby="gmail-connections-title">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-[#062b1f]" id="gmail-connections-title">Gmail connections</h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-[#526059]">
            Connect the shared or recruiting inboxes that will send applications into this workspace.
          </p>
        </div>
        {canManage ? (
          <button
            className="h-10 rounded-full bg-[#062b1f] px-5 text-sm font-semibold text-white transition hover:bg-[#031a13] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#588100] disabled:cursor-not-allowed disabled:opacity-60"
            disabled={connecting}
            onClick={() => void connect()}
            type="button"
          >
            {connecting ? "Opening Google..." : connections.length > 0 ? "Add Gmail account" : "Connect Gmail"}
          </button>
        ) : null}
      </div>

      <p className="mt-4 rounded-xl border border-[#dfe4dc] bg-[#f6f7f3] px-4 py-3 text-sm leading-6 text-[#526059]">
        ApplyAI requests read-only Gmail access. Inbox synchronization and application importing are enabled in the next setup phase.
      </p>

      {notice ? <p className="mt-4 text-sm font-semibold text-[#4a7b12]" role="status">{notice}</p> : null}
      {callbackError || error ? <p className="mt-4 rounded-xl border border-[#efc8bf] bg-[#fff7f4] px-4 py-3 text-sm font-medium text-[#8b281f]" role="alert">{callbackError || error}</p> : null}

      {loading ? (
        <div className="mt-5 grid gap-2" aria-label="Loading Gmail connections">
          <div className="h-20 animate-pulse rounded-xl bg-[#eff1ec]" />
          <div className="h-20 animate-pulse rounded-xl bg-[#eff1ec]" />
        </div>
      ) : connections.length === 0 ? (
        <div className="mt-5 rounded-xl border border-dashed border-[#cfd5cc] px-5 py-7 text-center">
          <p className="text-sm font-semibold text-[#20332a]">No Gmail accounts connected</p>
          <p className="mt-1 text-sm text-[#657167]">
            {canManage ? "Connect a recruiting inbox to prepare email application importing." : "A workspace owner can connect a recruiting inbox."}
          </p>
        </div>
      ) : (
        <ul className="mt-5 divide-y divide-[#e5e8e2] border-y border-[#e1e5de]">
          {connections.map((connection) => (
            <li className="py-4" key={connection.id}>
              <div className="flex flex-wrap items-center gap-4">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-[#f0f3ed] text-[#405047]">
                  <GmailIcon />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-sm font-semibold text-[#20332a]">{connection.email}</p>
                    <span className={`text-xs font-semibold ${connection.status === "active" ? "text-[#4a7b12]" : "text-[#9a5d00]"}`}>
                      {connection.status === "active" ? "Connected" : "Reconnect required"}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-5 text-[#657167]">
                    Connected {formatDate(connection.connected_at)} · Last sync {connection.last_synced_at ? formatDate(connection.last_synced_at) : "not started"}
                  </p>
                </div>
                {canManage ? (
                  confirmingId === connection.id ? (
                    <div className="flex items-center gap-2">
                      <button className="h-9 rounded-lg px-3 text-sm font-semibold text-[#526059] hover:bg-[#f0f2ee]" onClick={() => setConfirmingId(null)} type="button">Cancel</button>
                      <button className="h-9 rounded-lg border border-[#d99e92] px-3 text-sm font-semibold text-[#9b3025] hover:bg-[#fff4f1] disabled:opacity-60" disabled={disconnectingId === connection.id} onClick={() => void disconnect(connection)} type="button">
                        {disconnectingId === connection.id ? "Disconnecting..." : "Confirm disconnect"}
                      </button>
                    </div>
                  ) : (
                    <button className="h-9 rounded-lg px-3 text-sm font-semibold text-[#657167] transition hover:bg-[#f0f2ee] hover:text-[#20332a] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#588100]" onClick={() => setConfirmingId(connection.id)} type="button">Disconnect</button>
                  )
                ) : null}
              </div>
              {connection.last_error ? <p className="mt-2 pl-14 text-xs font-medium text-[#9a5d00]">{connection.last_error}</p> : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
