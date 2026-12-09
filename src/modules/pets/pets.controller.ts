import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { ApiErrors } from '../../common/decorators/api-errors.decorator';
import { CoupleContext, CurrentCouple } from '../../common/decorators/current-couple.decorator';
import { ErrorCode } from '../../common/errors/error-code';
import { CoupleMemberGuard } from '../../common/guards/couple-member.guard';
import { PetDto, PlaceItemDto, RenamePetDto, RoomDto, XpRulesDto } from './dto/pet.dto';
import { PetsService } from './pets.service';

@ApiTags('pet')
@ApiBearerAuth()
@ApiErrors(ErrorCode.UNAUTHORIZED, ErrorCode.COUPLE_NOT_FOUND)
@UseGuards(CoupleMemberGuard)
@Controller('pet')
export class PetsController {
  constructor(private readonly pets: PetsService) {}

  @Get()
  @ApiOperation({ summary: '펫 상태 (배고픔·애정도는 조회 시점 계산), 오늘 행동 횟수, 오늘 XP' })
  @ApiOkResponse({ type: PetDto })
  get(@CurrentCouple() couple: CoupleContext): Promise<PetDto> {
    return this.pets.get(couple);
  }

  @Post('hatch')
  @ApiOperation({ summary: '부화 (종 결정, 둘에게 pet:updated)' })
  @ApiCreatedResponse({ type: PetDto })
  @ApiErrors(ErrorCode.PET_ALREADY_HATCHED, ErrorCode.COUPLE_INFO_REQUIRED)
  hatch(@CurrentCouple() couple: CoupleContext): Promise<PetDto> {
    return this.pets.hatch(couple);
  }

  @Patch()
  @ApiOperation({ summary: '펫 이름 (최대 8자, 둘 다 반영)' })
  @ApiOkResponse({ type: PetDto })
  @ApiErrors(ErrorCode.VALIDATION_FAILED, ErrorCode.PET_NOT_HATCHED)
  rename(@CurrentCouple() couple: CoupleContext, @Body() dto: RenamePetDto): Promise<PetDto> {
    return this.pets.rename(couple, dto.name);
  }

  @Post('feed')
  @ApiOperation({ summary: '밥 주기 (커플 공용 하루 3회)' })
  @ApiCreatedResponse({ type: PetDto })
  @ApiErrors(ErrorCode.PET_NOT_HATCHED, ErrorCode.DAILY_LIMIT_REACHED)
  feed(@CurrentCouple() couple: CoupleContext): Promise<PetDto> {
    return this.pets.feed(couple);
  }

  @Post('pet')
  @ApiOperation({ summary: '쓰다듬기 (커플 공용 하루 5회)' })
  @ApiCreatedResponse({ type: PetDto })
  @ApiErrors(ErrorCode.PET_NOT_HATCHED, ErrorCode.DAILY_LIMIT_REACHED)
  pet(@CurrentCouple() couple: CoupleContext): Promise<PetDto> {
    return this.pets.pet(couple);
  }

  @Get('room')
  @ApiOperation({ summary: '방 아이템 보유/배치 + 액자에 걸 그림' })
  @ApiOkResponse({ type: RoomDto })
  room(@CurrentCouple() couple: CoupleContext): Promise<RoomDto> {
    return this.pets.room(couple);
  }

  @Patch('room/items/:itemId')
  @ApiOperation({ summary: '방 아이템 배치/해제 (레벨 해금 필요)' })
  @ApiOkResponse({ type: RoomDto })
  @ApiErrors(ErrorCode.ROOM_ITEM_NOT_FOUND, ErrorCode.ROOM_ITEM_LOCKED)
  placeItem(
    @CurrentCouple() couple: CoupleContext,
    @Param('itemId') itemId: string,
    @Body() dto: PlaceItemDto,
  ): Promise<RoomDto> {
    return this.pets.placeItem(couple, itemId, dto.placed);
  }

  @Get('xp-rules')
  @ApiOperation({ summary: '경험치 규칙 표 (설정값)' })
  @ApiOkResponse({ type: XpRulesDto })
  xpRules(): XpRulesDto {
    return this.pets.xpRules();
  }
}
