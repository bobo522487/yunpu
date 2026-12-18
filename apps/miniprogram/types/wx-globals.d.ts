// 微信小程序运行时全局与 CommonJS 最小类型声明（隔离 Node 环境，不引入 @types/node）。
declare var wx: Record<string, any>;
declare function App(options: Record<string, any>): void;
declare function Page(options: Record<string, any>): void;
declare function Component(options: Record<string, any>): void;
declare function Behavior(options: Record<string, any>): string;
declare function getApp<T = Record<string, any>>(): T;
declare function getCurrentPages(): Array<Record<string, any>>;

declare var module: { exports: any };
declare var exports: any;
declare function require(id: string): any;

declare function setTimeout(handler: (...args: any[]) => void, timeout?: number): number;
declare function clearTimeout(handle?: number | null): void;
declare function setInterval(handler: (...args: any[]) => void, timeout?: number): number;
declare function clearInterval(handle?: number | null): void;
