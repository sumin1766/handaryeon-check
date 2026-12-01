import { denominationOptions } from "@/lib/denominations";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";

export function DenominationSelect({ value, onChange }: {
  value: string;
  onChange: (value: string) => void;
}) {
  // Prefix option values so the empty selection cannot collide with a legacy value.
  return (
    <Select value={`value:${value}`} onValueChange={(next) => onChange(next.slice(6))}>
      <SelectTrigger aria-label="교단명 (선택)" className="h-10 min-w-0 whitespace-normal text-left [&>span]:line-clamp-none [&>span]:break-words">
        <SelectValue />
      </SelectTrigger>
      <SelectContent className="max-w-[calc(100vw-2rem)]">
        <SelectItem value="value:">교단을 선택해 주세요 (선택 사항)</SelectItem>
        {denominationOptions(value).map((name) => (
          <SelectItem key={name} value={`value:${name}`} className="break-words">{name}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}