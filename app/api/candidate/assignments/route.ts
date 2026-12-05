import {NextRequest,NextResponse} from "next/server";
import {requireApiUser} from "@/lib/server/auth";
import {candidateAssignments,candidateAssessment} from "@/lib/server/invitations";
import {failure,ApiError,uuidPattern} from "@/lib/server/http";
export const runtime="nodejs";
export async function GET(request:NextRequest){try{return NextResponse.json({assignments:await candidateAssignments(await requireApiUser(request))},{headers:{"Cache-Control":"no-store"}});}catch(e){return failure(e);}}