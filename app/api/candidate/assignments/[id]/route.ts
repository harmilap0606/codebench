import {NextRequest,NextResponse} from "next/server";
import {requireApiUser} from "@/lib/server/auth";
import {candidateAssignments,candidateAssessment} from "@/lib/server/invitations";
import {failure,ApiError,uuidPattern} from "@/lib/server/http";
export const runtime="nodejs";
export async function GET(request:NextRequest,context:{params:Promise<{id:string}>}){try{const user=await requireApiUser(request),{id}=await context.params;if(!uuidPattern.test(id))throw new ApiError(404,"Assignment not found.");return NextResponse.json(await candidateAssessment(user,id),{headers:{"Cache-Control":"no-store"}});}catch(e){return failure(e);}}