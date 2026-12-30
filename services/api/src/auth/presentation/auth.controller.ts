import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { Public } from '../../shared/http/public.decorator';
import { AuthService } from '../application/auth.service';
import { LoginDto, RegisterDto } from './auth.dto';

@Public()
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('register')
  register(@Body() body: RegisterDto) {
    return this.auth.register(body);
  }

  @Post('login')
  @HttpCode(200)
  login(@Body() body: LoginDto) {
    return this.auth.login(body);
  }
}
