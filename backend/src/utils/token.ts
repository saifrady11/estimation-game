
import { SignJWT, jwtVerify } from "jose";

function secret() {
  const value = process.env.JWT_SECRET;
  if (!value || value.length < 32) throw new Error("JWT_SECRET must be at least 32 characters.");
  return new TextEncoder().encode(value);
}

export async function createToken(userId: string, profileId: string) {
  return new SignJWT({ profileId })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime("2h")
    .sign(secret());
}

export async function verifyToken(token: string) {
  const { payload } = await jwtVerify(token, secret());
  if (!payload.sub || typeof payload.profileId !== "string") throw new Error("Invalid token");
  return { userId: payload.sub, profileId: payload.profileId };
}
