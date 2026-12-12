declare module "rainbow-code/dist/rainbow.js" {
	const Rainbow: {
		extend(language: string, patterns: object[], inherits?: string): void;
		colorSync?: (code: string, lang: string) => string;
	};
	export default Rainbow;
}
declare module "rainbow-code/src/language/*.js";
