"use client";
import { Button } from "@/components/ui/button";

export const PrintButton = () => <Button variant="gold" onClick={() => window.print()}>Imprimir / guardar PDF</Button>;
