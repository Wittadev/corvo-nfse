import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  ValidateIf,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { ALL_API_KEY_SCOPES, type ApiKeyScope } from '../domain/api-key';

export class CreateApiKeyDto {
  @ApiProperty({ description: 'API key name' })
  @IsString()
  name!: string;

  @ApiProperty({ description: 'Environment', enum: ['live', 'test'] })
  @IsIn(['live', 'test'])
  environment!: 'live' | 'test';

  @ApiProperty({
    description: 'Primary API key scope (optional when scopes[] is provided)',
    enum: [...ALL_API_KEY_SCOPES],
    required: false,
  })
  @ValidateIf((o: CreateApiKeyDto) => !o.scopes || o.scopes.length === 0)
  @IsIn([...ALL_API_KEY_SCOPES])
  scope?: ApiKeyScope;

  @ApiProperty({
    description: 'Granular scopes granted to the API key',
    enum: [...ALL_API_KEY_SCOPES],
    isArray: true,
    required: false,
  })
  @ValidateIf((o: CreateApiKeyDto) => !o.scope || o.scopes !== undefined)
  @IsArray()
  @ArrayMinSize(1)
  @IsIn([...ALL_API_KEY_SCOPES], { each: true })
  scopes?: ApiKeyScope[];

  @ApiProperty({ description: 'Expiration date (optional)', required: false })
  @IsOptional()
  @IsDateString()
  expiresAt?: string;
}
