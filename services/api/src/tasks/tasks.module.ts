import { Module } from '@nestjs/common';
import {
  ChangeTaskStatusUseCase,
  CreateTaskUseCase,
  DeleteTaskUseCase,
  GetTasksSnapshotUseCase,
  GetTaskUseCase,
  ListTasksUseCase,
  UpdateTaskUseCase,
} from './application/task-use-cases';
import { TaskFactory } from './domain/task.factory';
import { TASK_REPOSITORY } from './domain/task.repository';
import { TaskStatusTransitionPolicy } from './domain/task-status-transition.policy';
import { PostgresTaskRepository } from './infrastructure/postgres-task.repository';
import { InternalTasksController } from './presentation/internal-tasks.controller';
import { TasksController } from './presentation/tasks.controller';

@Module({
  controllers: [TasksController, InternalTasksController],
  providers: [
    TaskFactory,
    TaskStatusTransitionPolicy,
    CreateTaskUseCase,
    ListTasksUseCase,
    GetTaskUseCase,
    UpdateTaskUseCase,
    ChangeTaskStatusUseCase,
    DeleteTaskUseCase,
    GetTasksSnapshotUseCase,
    { provide: TASK_REPOSITORY, useClass: PostgresTaskRepository },
  ],
})
export class TasksModule {}
