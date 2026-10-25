import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/lib/server/auth";
import { deleteProfilePicture, getProfilePicture, saveProfilePicture } from "@/lib/server/profile-picture";
import { body, failure, mutationGuard, ApiError } from "@/lib/server/http";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    const user = await requireApiUser(request);
    return NextResponse.json({ picture: await getProfilePicture(user.id) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error);
  }
}

export async function PUT(request: NextRequest) {
  try {
    mutationGuard(request);
    const user = await requireApiUser(request);
    const data = await body(request);
    if (!data || typeof data !== "object" || Array.isArray(data) ||
        !("picture" in data) || typeof data.picture !== "string") {
      throw new ApiError(400, "Choose a JPEG profile picture.");
    }
    await saveProfilePicture(user.id, data.picture);
    return NextResponse.json({ picture: data.picture }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    mutationGuard(request);
    const user = await requireApiUser(request);
    await deleteProfilePicture(user.id);
    return NextResponse.json({ picture: null }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error);
  }
}
