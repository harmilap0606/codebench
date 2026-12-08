import {NextRequest,NextResponse} from "next/server";
import {requireApiUser} from "@/lib/server/auth";
import {ApiError,failure,mutationGuard,uuidPattern} from "@/lib/server/http";
import {authoringBody} from "@/lib/server/authoring-http";
export const runtime="nodejs";
import {inspectInvitation} from "@/lib/server/invitations";
import {tokenRequest} from "@/lib/invitations/core";
export async function POST(request:NextRequest){try{mutationGuard(request);const user=await requireApiUser(request);const parsed=tokenRequest.safeParse(await authoringBody(request));if(!parsed.success)throw new ApiError(400,"Invalid invitation link.");return NextResponse.json(await inspectInvitation(user,parsed.data.token),{headers:{"Cache-Control":"no-store"}});}catch(e){return failure(e);}}
