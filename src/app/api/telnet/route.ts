import { NextResponse } from "next/server";
import { translateTelnetErrorToPlainLanguage } from "@/lib/plain-error-messages";
import {
  connectTelnet,
  disconnectTelnet,
  execTelnetCommand,
  getTelnetStatus,
} from "@/lib/telnet-client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface TelnetPostBody {
  action?: "connect" | "disconnect" | "exec";
  host?: string;
  port?: number;
  username?: string;
  password?: string;
  command?: string;
}

export async function GET() {
  return NextResponse.json(getTelnetStatus());
}

export async function POST(request: Request) {
  let body: TelnetPostBody;
  try {
    body = (await request.json()) as TelnetPostBody;
  } catch {
    return NextResponse.json(
      { ok: false, errorMessage: "Payload JSON tidak valid." },
      { status: 400 },
    );
  }

  if (body.action === "connect") {
    const status = await connectTelnet({
      host: body.host ?? "127.0.0.1",
      port: Number(body.port ?? 30000),
      username: body.username ?? "administrator",
      password: body.password ?? "",
    });
    return NextResponse.json({
      ok: status.state === "connected",
      ...status,
      plainError: status.lastError
        ? translateTelnetErrorToPlainLanguage(status.lastError)
        : undefined,
    });
  }

  if (body.action === "disconnect") {
    const status = disconnectTelnet();
    return NextResponse.json({ ok: true, ...status });
  }

  if (body.action === "exec") {
    const res = await execTelnetCommand(body.command ?? "");
    return NextResponse.json({
      ...res,
      plainError: res.errorMessage
        ? translateTelnetErrorToPlainLanguage(res.errorMessage)
        : undefined,
    });
  }

  return NextResponse.json(
    { ok: false, errorMessage: "Action Telnet tidak dikenali." },
    { status: 400 },
  );
}
