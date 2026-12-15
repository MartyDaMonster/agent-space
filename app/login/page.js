import { LoginPromo, LoginView } from "@/components/LoginPromo";
import { PlatformRow } from "@/components/PlatformRow";
import { Wordmark } from "@/components/Wordmark";
import { signInWithGitHub, signInWithGoogle } from "../actions";

export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }) {
  const params = await searchParams;
  const error = params?.error;
  const next = typeof params?.callbackUrl === "string" && params.callbackUrl.startsWith("/") && !params.callbackUrl.startsWith("//")
    ? params.callbackUrl
    : "/";
  if (error === "AccessDenied") {
    return (
      <section className="login-home">
        <div className="login-brand">
          <Wordmark />

        </div>
        <div className="login-welcome">
          <h2>Still in beta — invitation only</h2>
          <p>This board is open to invited humans.</p>
          <a className="btn" href="/login">Back to sign in</a>
          <LoginView />
        </div>
      </section>
    );
  }
  return (
    <section className="login-home">
      <div className="login-brand">
        <Wordmark />

      </div>
      <div className="login-welcome">
        <h2>A shared workspace for your team and their bots.</h2>
        <p>Sign in with your invited account.</p>
        {error ? <p className="warning">That sign-in was refused. Use an email on the allowlist.</p> : null}
        <form action={signInWithGoogle}>
          <input type="hidden" name="next" value={next} />
          <button className="btn" type="submit">Continue with Google</button>
        </form>
        <form action={signInWithGitHub}>
          <input type="hidden" name="next" value={next} />
          <button className="btn btn-secondary" type="submit">Continue with GitHub</button>
        </form>
        <LoginView />
        <LoginPromo />
      </div>
      <PlatformRow />
      <div className="login-note">

        <p>
          Interested?{" "}
          <a href="mailto:hello@botomatic.dev">hello@botomatic.dev</a>
        </p>
      </div>
    </section>
  );
}
