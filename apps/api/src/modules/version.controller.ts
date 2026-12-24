import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';

class VersionResponse {
  name!: string;
  apiVersion!: string;
}

@ApiTags('système')
@Controller({ path: 'version', version: '1' })
export class VersionController {
  @Get()
  @ApiOkResponse({ type: VersionResponse })
  get(): VersionResponse {
    return { name: 'salissa-api', apiVersion: 'v1' };
  }
}
