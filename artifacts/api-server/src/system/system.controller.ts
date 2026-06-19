import { Controller, Get } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { SystemService } from './system.service';
import { Public } from '../common/decorators/public.decorator';

@ApiTags('System')
@Controller({ path: 'system', version: '1' })
export class SystemController {
  constructor(private readonly systemService: SystemService) {}

  @Public()
  @Get('health')
  @ApiOperation({ summary: 'Health check' })
  health() { return this.systemService.getHealth(); }

  @Public()
  @Get('info')
  @ApiOperation({ summary: 'API info' })
  info() { return this.systemService.getInfo(); }
}
