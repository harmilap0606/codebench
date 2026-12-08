import {NextRequest,NextResponse} from "next/server";
import {requireApiUser} from "@/lib/server/auth";
import {ApiError,failure,mutationGuard,uuidPattern} from "@/lib/server/http";
import {authoringBody} from "@/lib/server/authoring-http";
export const runtime="nodejs";
import {listInvitations,createInvitations} from "@/lib/server/invitations";
import {invitationRequest} from "@/lib/invitations/core";
type Context={params:Promise<{id:string}>};
export async function GET(request:NextRequest,context:Context){try{const user=await requireApiUser(request),{id}=await context.params;if(!uuidPattern.test(id))throw new ApiError(404,"Version not found.");return NextResponse.json(await listInvitations(user,id),{headers:{"Cache-Control":"no-store"}});}catch(e){return failure(e);}}
export async function POST(request:NextRequest,context:Context){try{mutationGuard(request);const user=await requireApiUser(request),{id}=await context.params;if(!uuidPattern.test(id))throw new ApiError(404,"Version not found.");const parsed=invitationRequest.safeParse(await authoringBody(request));if(!parsed.success)throw new ApiError(400,parsed.error.issues[0]?.message??"Invalid recipients.");return NextResponse.json(await createInvitations(user,id,parsed.data.emails,parsed.data.expiresInHours),{status:202,headers:{"Cache-Control":"no-store"}});}catch(e){return failure(e);}}
