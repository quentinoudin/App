import { NextResponse, type NextRequest } from "next/server";

/**
 * Protection simple par mot de passe (authentification HTTP Basic) :
 * le navigateur du téléphone demande identifiant + mot de passe une fois.
 * Activée seulement si APP_PASSWORD est défini.
 */
export function proxy(req: NextRequest) {
  const password = process.env.APP_PASSWORD;
  if (!password) return NextResponse.next();

  const header = req.headers.get("authorization") ?? "";
  if (header.startsWith("Basic ")) {
    const [, pass] = atob(header.slice(6)).split(/:(.*)/s);
    if (pass === password) return NextResponse.next();
  }
  return new NextResponse("Mot de passe requis", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="Canettotheque", charset="UTF-8"' },
  });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|icon.svg).*)"],
};
