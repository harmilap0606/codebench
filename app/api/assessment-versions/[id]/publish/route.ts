import {NextRequest,NextResponse} from "next/server";
import {requireApiUser} from "@/lib/server/auth";
import { assertCanGenerateAssessments } from "@/lib/server/authoring";
import {publishAssessment} from "@/lib/server/publication";
import {deleteQuestionSchema} from "@/lib/authoring/contracts";
import {authoringBody} from "@/lib/server/authoring-http";
import {ApiError,failure,mutationGuard,uuidPattern} from "@/lib/server/http";
export const runtime="nodejs";
type Context={params:Promise<{id:string}>};
export async function POST(request:NextRequest,context:Context){try{mutationGuard(request);const user=await requireApiUser(request);assertCanGenerateAssessments(user);const{id}=await context.params;if(!uuidPattern.test(id))throw new ApiError(404,"Version not found.");const parsed=deleteQuestionSchema.safeParse(await authoringBody(request));if(!parsed.success)throw new ApiError(400,"Valid revision required.");return NextResponse.json(await publishAssessment(user,id,parsed.data.revision),{status:200,headers:{"Cache-Control":"no-store"}});}catch(e){return failure(e);}}
