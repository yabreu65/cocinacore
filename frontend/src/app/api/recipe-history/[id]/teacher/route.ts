import type { NextRequest } from 'next/server';
import { handleCookingTeacherRequest } from '@/lib/cooking-teacher-handler';

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  return handleCookingTeacherRequest(request, context, 'history');
}
