import {NextRequest,NextResponse} from "next/server";
import {requireApiUser} from "@/lib/server/auth";
import {ApiError,failure,mutationGuard,uuidPattern} from "@/lib/server/http";
import {authoringBody} from "@/lib/server/authoring-http";
export const runtime="nodejs";
import {resendInvitation,revokeInvitation} from "@/lib/server/invitations";
import {resendRequest} from "@/lib/invitations/core";
type Context={params:Promise<{id:string;invitationId:string}>};
export async function POST(request:NextRequest,context:Context){try{mutationGuard(request);const user=await requireApiUser(request),{id,invitationId}=await context.params;if(!uuidPattern.test(id)||!uuidPattern.test(invitationId))throw new ApiError(404,"Invitation not found.");const parsed=resendRequest.safeParse(await authoringBody(request));if(!parsed.success)throw new ApiError(400,"Invalid invitation expiry.");return NextResponse.json(await resendInvitation(user,id,invitationId,parsed.data.expiresInHours),{headers:{"Cache-Control":"no-store"}});}catch(e){return failure(e);}}
