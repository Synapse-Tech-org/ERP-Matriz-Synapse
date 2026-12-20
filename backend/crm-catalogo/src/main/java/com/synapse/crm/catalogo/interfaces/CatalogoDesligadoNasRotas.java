package com.synapse.crm.catalogo.interfaces;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.springframework.context.annotation.Configuration;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import com.synapse.crm.catalogo.application.FlagDoCatalogo;

/**
 * Flag {@code automacao_produtos} desligada → 404 em toda rota do catalogo, publica e interna, para qualquer
 * papel (desenho, secao 1). Num lugar so, antes do controller e portanto antes do {@code @PreAuthorize}: sem
 * isso, um ATENDENTE receberia 403 e descobriria que o recurso existe; e cada controller novo teria de
 * lembrar de chamar {@link FlagDoCatalogo#exigir()}.
 *
 * <p>So age sobre controllers do proprio catalogo: rota inexistente sob o prefixo continua sendo o 404
 * normal do Spring, e a falha lancada aqui e sempre tratada por {@link ProblemasDoCatalogo}.
 */
@Configuration
class CatalogoDesligadoNasRotas implements WebMvcConfigurer {

    static final String ROTAS_PUBLICAS = "/api/v1/automacao/produtos/**";
    static final String ROTAS_INTERNAS = "/internal/v1/produtos/**";
    private static final String PACOTE_DO_CATALOGO = "com.synapse.crm.catalogo.";

    private final FlagDoCatalogo flag;

    CatalogoDesligadoNasRotas(FlagDoCatalogo flag) {
        this.flag = flag;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registro) {
        registro.addInterceptor(new ExigirFlag(flag)).addPathPatterns(ROTAS_PUBLICAS, ROTAS_INTERNAS);
    }

    record ExigirFlag(FlagDoCatalogo flag) implements HandlerInterceptor {

        @Override
        public boolean preHandle(HttpServletRequest requisicao, HttpServletResponse resposta, Object handler) {
            if (handler instanceof HandlerMethod metodo
                    && metodo.getBeanType().getName().startsWith(PACOTE_DO_CATALOGO)) {
                flag.exigir();
            }
            return true;
        }
    }
}
