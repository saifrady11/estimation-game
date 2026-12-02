import { Request, Response } from "express";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { pool } from "../config/database";

const createSchema = z.object({
  name: z.string().trim().min(2).max(60),
  maxPlayers: z.number().int().min(2).max(12).optional().default(6)
});
const joinSchema = z.object({ code: z.string().trim().min(4).max(12) });

async function createUniqueCode(client: any): Promise<string> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = randomBytes(4).toString("hex").slice(0, 6).toUpperCase();
    const existing = await client.query("select 1 from public.rooms where code=$1", [code]);
    if (existing.rowCount === 0) return code;
  }
  throw new Error("Could not generate a room code. Please try again.");
}

export async function createRoom(req: Request, res: Response) {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Enter a room name between 2 and 60 characters." });
  const client = await pool.connect();
  try {
    await client.query("begin");
    const profile = await client.query(
      "select display_name from public.player_profiles where user_id=$1",
      [req.auth!.userId]
    );
    if (!profile.rows[0]) {
      await client.query("rollback");
      return res.status(404).json({ error: "Your player profile was not found. Please sign in again." });
    }
    const code = await createUniqueCode(client);
    const roomResult = await client.query(
      "insert into public.rooms(code,name,host_id,max_players) values($1,$2,$3,$4) returning id,code,name,status,max_players,current_round,created_at",
      [code, parsed.data.name, req.auth!.userId, parsed.data.maxPlayers]
    );
    const room = roomResult.rows[0];
    await client.query(
      "insert into public.room_players(room_id,user_id,display_name) values($1,$2,$3)",
      [room.id, req.auth!.userId, profile.rows[0].display_name]
    );
    await client.query("commit");
    return res.status(201).json({ room, players: [{ userId: req.auth!.userId, displayName: profile.rows[0].display_name, score: 0 }] });
  } catch (error) {
    await client.query("rollback");
    console.error("Create room failed:", error);
    return res.status(500).json({ error: "Could not create the room. Please try again." });
  } finally {
    client.release();
  }
}

export async function joinRoom(req: Request, res: Response) {
  const parsed = joinSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Enter a valid room code." });
  const client = await pool.connect();
  try {
    await client.query("begin");
    const roomResult = await client.query(
      "select id,code,name,host_id,status,max_players,current_round,created_at from public.rooms where code=$1 for update",
      [parsed.data.code.toUpperCase()]
    );
    const room = roomResult.rows[0];
    if (!room) {
      await client.query("rollback");
      return res.status(404).json({ error: "Room not found. Check the code and try again." });
    }
    const existing = await client.query(
      "select id from public.room_players where room_id=$1 and user_id=$2",
      [room.id, req.auth!.userId]
    );
    if (!existing.rowCount) {
      if (room.status !== "lobby") {
        await client.query("rollback");
        return res.status(409).json({ error: "This game has already started." });
      }
      const count = await client.query("select count(*)::int as count from public.room_players where room_id=$1", [room.id]);
      if (count.rows[0].count >= room.max_players) {
        await client.query("rollback");
        return res.status(409).json({ error: "This room is full." });
      }
      const profile = await client.query("select display_name from public.player_profiles where user_id=$1", [req.auth!.userId]);
      if (!profile.rows[0]) {
        await client.query("rollback");
        return res.status(404).json({ error: "Your player profile was not found." });
      }
      await client.query(
        "insert into public.room_players(room_id,user_id,display_name) values($1,$2,$3)",
        [room.id, req.auth!.userId, profile.rows[0].display_name]
      );
    }
    const playersResult = await client.query(
      "select user_id as \"userId\",display_name as \"displayName\",score from public.room_players where room_id=$1 order by joined_at",
      [room.id]
    );
    await client.query("commit");
    return res.json({ room, players: playersResult.rows });
  } catch (error) {
    await client.query("rollback");
    console.error("Join room failed:", error);
    return res.status(500).json({ error: "Could not join the room. Please try again." });
  } finally {
    client.release();
  }
}

export async function getRoom(req: Request, res: Response) {
  try {
    const result = await pool.query(
      `select r.id,r.code,r.name,r.host_id as "hostId",r.status,r.max_players as "maxPlayers",
              r.current_round as "currentRound",r.created_at as "createdAt"
       from public.rooms r join public.room_players me on me.room_id=r.id
       where r.code=$1 and me.user_id=$2`,
      [String(req.params.code).toUpperCase(), req.auth!.userId]
    );
    if (!result.rows[0]) return res.status(404).json({ error: "Room not found or you are not a member." });
    const players = await pool.query(
      'select user_id as "userId",display_name as "displayName",score from public.room_players where room_id=$1 order by joined_at',
      [result.rows[0].id]
    );
    return res.json({ room: result.rows[0], players: players.rows });
  } catch (error) {
    console.error("Load room failed:", error);
    return res.status(500).json({ error: "Could not load this room." });
  }
}
