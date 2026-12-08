import {NextRequest,NextResponse} from "next/server";
import {requireApiUser} from "@/lib/server/auth";
import {ApiError,failure,mutationGuard,uuidPattern} from "@/lib/server/http";
import {authoringBody} from "@/lib/server/authoring-http";
export const runtime="nodejs";
import {resendInvitation,revokeInvitation} from "@/lib/server/invitations";
import {resendRequest} from "@/lib/invitations/core";
type Context={params:Promise<{id:string;invitationId:string}>};
export async function POST(request:NextRequest,context:Context){try{mutationGuard(request);const user=await requireApiUser(request),{id,invitationId}=await context.params;if(!uuidPattern.test(id)||!uuidPattern.test(invitationId))throw new ApiError(404,"Invitation not found.");return NextResponse.json(await revokeInvitation(user,id,invitationId),{headers:{"Cache-Control":"no-store"}});}catch(e){return failure(e);}}
