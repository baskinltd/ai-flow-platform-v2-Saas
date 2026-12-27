import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { LoginForm } from "./login-form";
import styles from "./login.module.css";

export const metadata: Metadata = { title: "Sign in | AI FLOW" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ returnTo?: string; reason?: string; switch?: string }> }) {
  const params = await searchParams;
  const returnTo = params.returnTo?.startsWith("/") && !params.returnTo.startsWith("//") ? params.returnTo : "/dashboard";
  const existing = await getSession();
  if (existing && !params.reason && !params.switch) {
    redirect(returnTo);
  }
  // Without the keys the Google button leads to an error page, so it stays
  // hidden until it can actually sign somebody in.
  const googleReady = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

  return (
    <main className={styles.page}>
      <section className={styles.panel}>
        <Link href="/" className={styles.brand}><span>AI</span> AI FLOW</Link>
        <LoginForm
          returnTo={returnTo}
          googleReady={googleReady}
          sessionExpired={params.reason === "session"}
          authError={params.reason && params.reason !== "session" ? params.reason : undefined}
        />
        <p className={styles.security}>
          Your password is sent only to the server. The browser receives a secure session cookie, not an access token.
        </p>
      </section>
      <aside className={styles.aside}>
        <div>
          <h2>Keep every channel in one workspace.</h2>
          <ul>
            <li>See connection health at a glance</li>
            <li>Recover expired permissions</li>
            <li>Control which accounts AI FLOW can use</li>
          </ul>
        </div>
      </aside>
    </main>
  );
}
