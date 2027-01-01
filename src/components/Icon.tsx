import {
  Activity, Archive, Award, BadgeCheck, Bath, BatteryCharging, BedDouble, Bike, BookOpen, Brain, Calendar, CalendarCheck, Camera, Dices, Flag, Laugh, Lightbulb, Palette, CalendarClock, CandyOff,
  CigaretteOff, Circle, CircleDot, Clapperboard, ClipboardList, Clock3, Code2, Coffee, Dog, Download, Droplets, Dumbbell, FileDown, Flame, FlameKindling,
  FlaskConical, Focus, Footprints, Gamepad2, Gift, Goal, GraduationCap, Hand, Heart, HeartPulse, Home, Hourglass, Keyboard, Languages, Leaf, LineChart,
  ListChecks, MapPin, MessagesSquare, Microscope, Monitor, Moon, Music, NotebookPen, PenLine, Phone, PiggyBank, Pill, Pizza, Plane, PlusCircle, RotateCcw, Salad,
  Scale, ShoppingBag, ShowerHead, Smartphone, Smile, SmilePlus, Sparkles, Sun, Sunset, Thermometer, Timer, Toilet, Trophy, UsersRound, UtensilsCrossed, WalletCards,
  WashingMachine, Apple, Baby, Candy, Cigarette, Cookie, CupSoda, Milk, Wind, Weight, Wine, WineOff, Zap, Briefcase, Bus, Car, ChefHat, Fuel, Mail, Presentation, Scissors, ShoppingCart, Trash2,
} from 'lucide-react';
import type { LucideProps } from 'lucide-react';
import type { ComponentType } from 'react';

/** Icons kept by name in records. Listed one by one, because the whole library is over a megabyte. */
const ICONS: Record<string, ComponentType<LucideProps>> = {
  Activity, Archive, Award, BadgeCheck, Bath, BatteryCharging, BedDouble, Bike, BookOpen, Brain, Calendar, CalendarCheck, Camera, Dices, Flag, Laugh, Lightbulb, Palette, CalendarClock, CandyOff,
  CigaretteOff, Circle, CircleDot, Clapperboard, ClipboardList, Clock3, Code2, Coffee, Dog, Download, Droplets, Dumbbell, FileDown, Flame, FlameKindling,
  FlaskConical, Focus, Footprints, Gamepad2, Gift, Goal, GraduationCap, Hand, Heart, HeartPulse, Home, Hourglass, Keyboard, Languages, Leaf, LineChart,
  ListChecks, MapPin, MessagesSquare, Microscope, Monitor, Moon, Music, NotebookPen, PenLine, Phone, PiggyBank, Pill, Pizza, Plane, PlusCircle, RotateCcw, Salad,
  Scale, ShoppingBag, ShowerHead, Smartphone, Smile, SmilePlus, Sparkles, Sun, Sunset, Thermometer, Timer, Toilet, Trophy, UsersRound, UtensilsCrossed, WalletCards,
  WashingMachine, Apple, Baby, Candy, Cigarette, Cookie, CupSoda, Milk, Wind, Weight, Wine, WineOff, Zap, Briefcase, Bus, Car, ChefHat, Fuel, Mail, Presentation, Scissors, ShoppingCart, Trash2,
};

export function Icon({ name, ...props }: { name?: string } & LucideProps) {
  const Shape = ICONS[name ?? ''] ?? Circle;
  return <Shape aria-hidden="true" {...props} />;
}
