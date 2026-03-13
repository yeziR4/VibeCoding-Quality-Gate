const API = "https://api.guerrillamail.com/ajax.php";

interface EmailMessage {
  id: string;
  from: string;
  subject: string;
  body: string;
  timestamp: string;
  verificationCode: string | null;
  verificationLink: string | null;
  autoClicked?: boolean;
}

function extractVerificationCode(body: string): string | null {
  if (!body) return null;
  const text = body.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ");
  const patterns = [
    /\b([0-9]{6})\b/,
    /\b([0-9]{8})\b/,
    /code[:\s]+([A-Z0-9]{4,8})/i,
    /verification[:\s]+([A-Z0-9]{4,8})/i,
    /token[:\s]+([A-Z0-9]{8,})/i,
    /pin[:\s]+([0-9]{4,6})/i,
  ];
  for (const p of patterns) {
    const m = text.match(p);
    if (m) return m[1];
  }
  return null;
}

function extractVerificationLink(body: string): string | null {
  if (!body) return null;
  const patterns = [
    /href=["']([^"']*(?:verify|verif|confirm|activate|activation|email-confirm|validate)[^"']*)/i,
    /href=["']([^"']*token=[^"']{20,}[^"']*)/i,
    /\b(https?:\/\/[^\s<>"]+(?:verify|confirm|activate|token)[^\s<>"]*)/i,
  ];
  for (const p of patterns) {
    const m = body.match(p);
    if (m) {
      let link = m[1].replace(/&amp;/g, "&").replace(/&#[0-9]+;/g, "");
      if (link.startsWith("http")) return link;
    }
  }
  return null;
}

class TempEmailSession {
  email: string | null = null;
  private sessionId: string | null = null;
  private sessionToken: string | null = null;
  inbox: EmailMessage[] = [];
  private pollingInterval: ReturnType<typeof setInterval> | null = null;
  onEmailReceived: ((email: EmailMessage) => void) | null = null;
  private seqNum = 0;

  private async _call(params: Record<string, string>, method: "GET" | "POST" = "GET"): Promise<any> {
    const base = `${API}?f=${params.f}&ip=1.2.3.4&agent=VibeCrawler`;
    const extra = Object.entries(params)
      .filter(([k]) => k !== "f")
      .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
      .join("&");
    const url = extra ? `${base}&${extra}` : base;

    const headers: Record<string, string> = { "Content-Type": "application/x-www-form-urlencoded" };
    if (this.sessionId) headers["Cookie"] = `PHPSESSID=${this.sessionId}`;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const res = await fetch(url, { method, headers, signal: controller.signal });

      const setCookie = res.headers.get("set-cookie") || "";
      const match = setCookie.match(/PHPSESSID=([^;]+)/);
      if (match) this.sessionId = match[1];

      return res.json();
    } finally {
      clearTimeout(timeout);
    }
  }

  async create(): Promise<string> {
    console.log("[TEMPMAIL] Creating new temp email...");
    const data = await this._call({ f: "get_email_address" });
    this.email = data.email_addr;
    this.sessionToken = data.sid_token;
    console.log(`[TEMPMAIL] Created: ${this.email}`);
    return this.email!;
  }

  async setUsername(username: string): Promise<string> {
    const data = await this._call(
      { f: "set_email_user", email_user: username, sid_token: this.sessionToken || "" },
      "POST"
    );
    this.email = data.email_addr;
    console.log(`[TEMPMAIL] Set username, new address: ${this.email}`);
    return this.email!;
  }

  async checkInbox(): Promise<EmailMessage[]> {
    const data = await this._call({ f: "check_email", seq: String(this.seqNum), sid_token: this.sessionToken || "" });
    const list: any[] = data.list || [];
    const newEmails: EmailMessage[] = [];

    for (const msg of list) {
      const id = String(msg.mail_id);
      if (!this.inbox.find((m) => m.id === id)) {
        const full = await this.fetchEmail(id);
        if (full) {
          newEmails.push(full);
          this.inbox.push(full);
          if (this.onEmailReceived) this.onEmailReceived(full);
        }
      }
    }

    if (list.length > 0) {
      this.seqNum = Math.max(...list.map((m) => parseInt(m.mail_id) || 0));
    }
    return newEmails;
  }

  async fetchEmail(emailId: string): Promise<EmailMessage | null> {
    try {
      const data = await this._call({ f: "fetch_email", email_id: emailId, sid_token: this.sessionToken || "" });
      return {
        id: emailId,
        from: data.mail_from || "",
        subject: data.mail_subject || "",
        body: data.mail_body || "",
        timestamp: new Date().toISOString(),
        verificationCode: extractVerificationCode(data.mail_body || ""),
        verificationLink: extractVerificationLink(data.mail_body || ""),
      };
    } catch (err: any) {
      console.error("[TEMPMAIL] fetchEmail error:", err.message);
      return null;
    }
  }

  startPolling(onEmail: (email: EmailMessage) => void): void {
    this.onEmailReceived = onEmail;
    this.pollingInterval = setInterval(() => {
      this.checkInbox().catch((err) => console.error("[TEMPMAIL] Poll error:", err.message));
    }, 3000);
    console.log(`[TEMPMAIL] Started polling for ${this.email}`);
  }

  stopPolling(): void {
    if (this.pollingInterval) {
      clearInterval(this.pollingInterval);
      this.pollingInterval = null;
    }
    console.log("[TEMPMAIL] Stopped polling");
  }

  async autoClickVerificationLinks(): Promise<string[]> {
    const clicked: string[] = [];
    for (const email of this.inbox) {
      if (email.verificationLink && !email.autoClicked) {
        try {
          console.log(`[TEMPMAIL] Auto-clicking: ${email.verificationLink}`);
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 10000);
          await fetch(email.verificationLink, { method: "GET", redirect: "follow", signal: controller.signal });
          clearTimeout(timeout);
          clicked.push(email.verificationLink);
          email.autoClicked = true;
          console.log(`[TEMPMAIL] ✅ Auto-clicked: ${email.verificationLink}`);
        } catch (err: any) {
          console.error("[TEMPMAIL] Auto-click failed:", err.message);
        }
      }
    }
    return clicked;
  }

  getSummary() {
    return {
      email: this.email,
      emailCount: this.inbox.length,
      emails: this.inbox.map((e) => ({
        id: e.id,
        from: e.from,
        subject: e.subject,
        timestamp: e.timestamp,
        hasVerificationCode: !!e.verificationCode,
        hasVerificationLink: !!e.verificationLink,
        verificationCode: e.verificationCode,
        autoClicked: e.autoClicked || false,
      })),
    };
  }
}

const sessions = new Map<string, TempEmailSession>();

export function createTempEmailSession(sessionId: string): TempEmailSession {
  const s = new TempEmailSession();
  sessions.set(sessionId, s);
  return s;
}

export function getTempEmailSession(sessionId: string): TempEmailSession | undefined {
  return sessions.get(sessionId);
}

export function deleteTempEmailSession(sessionId: string): void {
  const s = sessions.get(sessionId);
  if (s) s.stopPolling();
  sessions.delete(sessionId);
}
