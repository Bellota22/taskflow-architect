import { Controller, Get, UseGuards } from '@nestjs/common';
import { InternalTokenGuard } from '../../shared/http/internal-token.guard';
import { Public } from '../../shared/http/public.decorator';
import { GetTasksSnapshotUseCase } from '../application/task-use-cases';

@Public()
@UseGuards(InternalTokenGuard)
@Controller('internal/tasks')
export class InternalTasksController {
  constructor(private readonly snapshot: GetTasksSnapshotUseCase) {}

  @Get('snapshot')
  getSnapshot() {
    return this.snapshot.execute();
  }
}
